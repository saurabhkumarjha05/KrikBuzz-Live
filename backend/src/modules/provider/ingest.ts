// Provider-match ingestion persistence. Upserts the normalized DTO into
// provider_matches (dedupe key: providerMatchId + matchDate) and appends an
// immutable snapshot row. This is the ONLY write path for provider data —
// it never touches Match/Ball, so demo scoring is structurally unaffected.
//
// Merge-on-ingest: provider endpoints have different depths — /matches and
// /cricScore are shallow, match_info is rich. A shallow snapshot must never
// erase fields a richer snapshot already provided, so null/empty fields in
// the incoming DTO fall back to the previous latest snapshot's values.

import { prisma } from '../../config/database.js'
import { Prisma } from '../../generated/prisma/client.js'
import type { PrismaClient } from '../../generated/prisma/client.js'
import type { ProviderMatchDto, ProviderInningsDto } from './types.js'

/** Snapshots older than this are pruned once a newer one exists. */
const SNAPSHOT_RETENTION_MS = 24 * 60 * 60 * 1000
/** Hard cap on retained snapshots per match as a safety bound. */
const SNAPSHOT_MAX_KEEP = 200

export interface IngestResult {
  providerMatchRowId: string
  snapshotId: string
  created: boolean
}

function mergeInnings(
  incoming: ProviderInningsDto[],
  previous: ProviderInningsDto[],
): ProviderInningsDto[] {
  // A source with no innings data must not wipe innings a richer source
  // already supplied. When both have data, index-aligned merge keeps the
  // richer per-innings fields (player figures survive summary refreshes).
  if (incoming.length === 0) return previous
  if (previous.length === 0) return incoming
  return incoming.map((inn, i) => {
    const prev = previous.find((p) => p.inning === inn.inning) ?? previous[i]
    if (!prev) return inn
    return {
      ...inn,
      battingTeam: inn.battingTeam ?? prev.battingTeam,
      runs: inn.runs ?? prev.runs,
      wickets: inn.wickets ?? prev.wickets,
      overs: inn.overs ?? prev.overs,
      runRate: inn.runRate ?? prev.runRate,
      batting: inn.batting?.length ? inn.batting : prev.batting,
      bowling: inn.bowling?.length ? inn.bowling : prev.bowling,
    }
  })
}

/**
 * Merge an incoming snapshot over the previous latest one. Identity fields
 * (providerMatchId, matchDate, source, fetchedAt) always come from the new
 * snapshot; status always reflects the newest fetch; once-true lifecycle
 * flags (matchStarted/matchEnded) never regress.
 */
export function mergeProviderDto(
  incoming: ProviderMatchDto,
  previous: ProviderMatchDto | null,
): ProviderMatchDto {
  if (!previous) return incoming
  return {
    ...incoming,
    name: incoming.name !== 'Unknown match' ? incoming.name : previous.name,
    matchType: incoming.matchType ?? previous.matchType,
    statusRaw: incoming.statusRaw ?? previous.statusRaw,
    venue: incoming.venue ?? previous.venue,
    date: incoming.date ?? previous.date,
    dateTimeGMT: incoming.dateTimeGMT ?? previous.dateTimeGMT,
    teamA: incoming.teamA ?? previous.teamA,
    teamB: incoming.teamB ?? previous.teamB,
    teamAScore: incoming.teamAScore ?? previous.teamAScore,
    teamBScore: incoming.teamBScore ?? previous.teamBScore,
    tossWinner: incoming.tossWinner ?? previous.tossWinner,
    tossChoice: incoming.tossChoice ?? previous.tossChoice,
    matchWinner: incoming.matchWinner ?? previous.matchWinner,
    matchStarted: incoming.matchStarted || previous.matchStarted,
    matchEnded: incoming.matchEnded || previous.matchEnded,
    seriesId: incoming.seriesId ?? previous.seriesId,
    innings: mergeInnings(incoming.innings, previous.innings),
  }
}

/** How many recent snapshots feed the merge baseline. */
const MERGE_LOOKBACK = 10

/**
 * Best-known prior state for a match: fold the newest MERGE_LOOKBACK
 * snapshots oldest→newest through mergeProviderDto, yielding per-field
 * newest-non-null values. Using several snapshots (not just the latest)
 * matters because independent poller phases can interleave — a shallow
 * snapshot landing between two rich ones must not become the merge base.
 */
async function recentMergedPayload(
  matchRowId: string,
  client: PrismaClient,
): Promise<ProviderMatchDto | null> {
  const snaps = await client.providerMatchSnapshot.findMany({
    where: { matchId: matchRowId },
    orderBy: { fetchedAt: 'desc' },
    take: MERGE_LOOKBACK,
    select: { payload: true },
  })
  if (snaps.length === 0) return null
  // Fold oldest→newest so the newest non-null value per field wins.
  let acc: ProviderMatchDto | null = null
  for (const s of [...snaps].reverse()) {
    acc = mergeProviderDto(s.payload as unknown as ProviderMatchDto, acc)
  }
  return acc
}

/**
 * Persist one normalized provider snapshot. Idempotent: re-ingesting the
 * same (providerMatchId, matchDate) updates the match row and appends a
 * new snapshot — replaying an old payload is safe because reads always take
 * the newest snapshot by fetchedAt.
 */
export async function ingestProviderMatch(
  dto: ProviderMatchDto,
  client: PrismaClient = prisma,
  opts: { skipIdenticalSnapshot?: boolean } = {},
): Promise<IngestResult> {
  const matchDate = dto.matchDate ?? ''
  const fetchedAt = new Date(dto.fetchedAt)
  const now = new Date()

  // Find-then-merge: the compound unique key may not exist yet on first
  // sight of a match, so look up the row first to get its id for the
  // previous-snapshot merge, then upsert.
  const existing = await client.providerMatch.findUnique({
    where: {
      providerMatchId_matchDate: { providerMatchId: dto.providerMatchId, matchDate },
    },
    select: { id: true },
  })
  const previous = existing ? await recentMergedPayload(existing.id, client) : null
  const merged = mergeProviderDto(dto, previous)

  const match = await client.providerMatch.upsert({
    where: {
      providerMatchId_matchDate: {
        providerMatchId: dto.providerMatchId,
        matchDate,
      },
    },
    create: {
      providerMatchId: dto.providerMatchId,
      matchDate,
      name: merged.name,
      matchType: merged.matchType,
      status: merged.status,
      venue: merged.venue,
      date: merged.date,
      dateTimeGMT: merged.dateTimeGMT,
      teamA: merged.teamA,
      teamB: merged.teamB,
      tossWinner: merged.tossWinner,
      tossChoice: merged.tossChoice,
      matchWinner: merged.matchWinner,
      matchStarted: merged.matchStarted,
      matchEnded: merged.matchEnded,
      seriesId: merged.seriesId,
      lastSeenAt: now,
      lastFetchAt: now,
      lastFetchError: null,
    },
    update: {
      name: merged.name,
      matchType: merged.matchType,
      status: merged.status,
      venue: merged.venue,
      date: merged.date,
      dateTimeGMT: merged.dateTimeGMT,
      teamA: merged.teamA,
      teamB: merged.teamB,
      tossWinner: merged.tossWinner,
      tossChoice: merged.tossChoice,
      matchWinner: merged.matchWinner,
      matchStarted: merged.matchStarted,
      matchEnded: merged.matchEnded,
      seriesId: merged.seriesId,
      lastSeenAt: now,
      lastFetchAt: now,
      lastFetchError: null,
    },
  })

  // Quota hygiene: polling endpoints return mostly-unchanged data. When the
  // merged result is identical to the latest snapshot, skip the snapshot
  // insert — the match row (lastSeenAt/lastFetchAt) is still refreshed.
  if (opts.skipIdenticalSnapshot && previous) {
    const prevJson = JSON.stringify(previous)
    const nextJson = JSON.stringify(merged)
    if (prevJson === nextJson) {
      return { providerMatchRowId: match.id, snapshotId: '', created: false }
    }
  }

  const snapshot = await client.providerMatchSnapshot.create({
    data: {
      matchId: match.id,
      source: merged.source,
      payload: merged as unknown as Prisma.InputJsonValue,
      fetchedAt,
    },
  })

  await pruneSnapshots(match.id, client)

  return { providerMatchRowId: match.id, snapshotId: snapshot.id, created: true }
}

/**
 * Record a fetch failure against a provider match without touching its
 * snapshots — last-good data is preserved and the error is visible for
 * diagnostics. Resolves the most recently seen row for the provider id.
 */
export async function recordProviderFetchError(
  providerMatchId: string,
  message: string,
  client: PrismaClient = prisma,
): Promise<void> {
  await client.providerMatch.updateMany({
    where: { providerMatchId },
    data: { lastFetchError: message.slice(0, 500) },
  })
}

/**
 * Retention: drop snapshots older than 24h (never the latest) and cap the
 * total per match. Runs after each ingest; cheap because it is indexed on
 * (matchId, fetchedAt).
 */
async function pruneSnapshots(matchRowId: string, client: PrismaClient): Promise<void> {
  const cutoff = new Date(Date.now() - SNAPSHOT_RETENTION_MS)

  // Never delete the newest snapshot even if it is itself older than cutoff
  // (e.g. provider went quiet) — last-good data must survive.
  const latest = await client.providerMatchSnapshot.findFirst({
    where: { matchId: matchRowId },
    orderBy: { fetchedAt: 'desc' },
    select: { fetchedAt: true },
  })
  if (latest && latest.fetchedAt > cutoff) {
    await client.providerMatchSnapshot.deleteMany({
      where: { matchId: matchRowId, fetchedAt: { lt: cutoff } },
    })
  }

  // Hard cap: keep the newest SNAPSHOT_MAX_KEEP rows.
  const count = await client.providerMatchSnapshot.count({ where: { matchId: matchRowId } })
  if (count > SNAPSHOT_MAX_KEEP) {
    const overflow = await client.providerMatchSnapshot.findMany({
      where: { matchId: matchRowId },
      orderBy: { fetchedAt: 'desc' },
      skip: SNAPSHOT_MAX_KEEP,
      select: { id: true },
    })
    await client.providerMatchSnapshot.deleteMany({
      where: { id: { in: overflow.map((s) => s.id) } },
    })
  }
}
