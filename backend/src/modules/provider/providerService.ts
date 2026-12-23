// Read model for provider matches. Serves the latest persisted snapshot per
// match with freshness metadata — never calls the provider, so these
// endpoints stay fast and available even when the provider is down
// (last-good data + stale flag, per quota-safety requirements).

import { prisma } from '../../config/database.js'
import { env } from '../../config/env.js'
import type { PrismaClient } from '../../generated/prisma/client.js'
import type { ProviderMatchDto, ProviderMatchListItem } from './types.js'

/** A snapshot older than this is reported as stale. */
export function providerStaleAfterMs(): number {
  return Math.max(env.CRICKETDATA_POLL_INTERVAL_MS * 4, 120_000)
}

function toListItem(dto: ProviderMatchDto, staleAfterMs: number): ProviderMatchListItem {
  const fetchedAtMs = Date.parse(dto.fetchedAt)
  const ageMs = Number.isFinite(fetchedAtMs) ? Math.max(0, Date.now() - fetchedAtMs) : Number.POSITIVE_INFINITY
  return { ...dto, stale: ageMs > staleAfterMs, ageMs }
}

/**
 * All provider matches that have at least one snapshot, newest activity
 * first within each status group (LIVE → SCHEDULED → COMPLETED → UNKNOWN).
 */
export async function listProviderMatches(
  client: PrismaClient = prisma,
): Promise<ProviderMatchListItem[]> {
  const matches = await client.providerMatch.findMany({
    orderBy: [{ lastSeenAt: 'desc' }],
    include: {
      snapshots: {
        orderBy: { fetchedAt: 'desc' },
        take: 1,
        select: { payload: true, fetchedAt: true },
      },
    },
  })

  const staleAfterMs = providerStaleAfterMs()
  const statusOrder: Record<string, number> = {
    LIVE: 0,
    SCHEDULED: 1,
    UNKNOWN: 2,
    COMPLETED: 3,
  }

  const items = matches
    .filter((m) => m.snapshots.length > 0)
    .map((m) => {
      // Payload was written by our own mapper — safe to trust the shape.
      const dto = m.snapshots[0]!.payload as unknown as ProviderMatchDto
      return toListItem(dto, staleAfterMs)
    })

  // Different endpoints can derive different matchDate values for the same
  // provider match (e.g. missing `date` in /matches), producing separate
  // dedupe-keyed rows. Collapse to one item per providerMatchId — the
  // freshest snapshot wins.
  const byProviderId = new Map<string, ProviderMatchListItem>()
  for (const item of items) {
    const existing = byProviderId.get(item.providerMatchId)
    if (!existing || item.ageMs < existing.ageMs) {
      byProviderId.set(item.providerMatchId, item)
    }
  }

  return [...byProviderId.values()].sort(
      (a, b) =>
        (statusOrder[a.status] ?? 9) - (statusOrder[b.status] ?? 9) ||
        b.ageMs - a.ageMs ||
        a.name.localeCompare(b.name),
    )
}

/**
 * Latest snapshot for a provider match id. When the provider reuses an id
 * across dates, the most recently seen occurrence wins.
 */
export async function getProviderMatch(
  providerMatchId: string,
  client: PrismaClient = prisma,
): Promise<ProviderMatchListItem | null> {
  const match = await client.providerMatch.findFirst({
    where: { providerMatchId },
    orderBy: [{ lastSeenAt: 'desc' }, { matchDate: 'desc' }],
    include: {
      snapshots: {
        orderBy: { fetchedAt: 'desc' },
        take: 1,
        select: { payload: true },
      },
    },
  })
  const latest = match?.snapshots[0]
  if (!match || !latest) return null
  const dto = latest.payload as unknown as ProviderMatchDto
  return toListItem(dto, providerStaleAfterMs())
}
