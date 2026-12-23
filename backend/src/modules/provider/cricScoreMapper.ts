// Maps a validated cricScore (match discovery) entry to the normalized
// ProviderMatchDto. Discovery rows are intentionally shallow: raw score
// strings are preserved verbatim, innings stay empty — detailed scorecard
// data arrives later via match_info ingestion.

import type { CricScoreMatch } from './schemas.js'
import type { ProviderMatchDto, ProviderMatchStatus } from './types.js'

function str(v: unknown): string | null {
  return typeof v === 'string' && v.trim() !== '' ? v.trim() : null
}

/**
 * `ms` is the provider's machine status. Confirmed values: 'fixture',
 * 'result'. Live-ish values are matched defensively; anything unrecognized
 * becomes UNKNOWN rather than a guess.
 */
export function normalizeCricScoreStatus(ms: string | null): ProviderMatchStatus {
  const s = (ms ?? '').toLowerCase()
  if (s === 'result' || s === 'completed' || s === 'ended') return 'COMPLETED'
  if (s === 'fixture' || s === 'scheduled' || s === 'notstarted' || s === 'not_started') {
    return 'SCHEDULED'
  }
  if (
    s === 'live' ||
    s === 'inprogress' ||
    s === 'in_progress' ||
    s === 'playing' ||
    s === 'progress'
  ) {
    return 'LIVE'
  }
  return 'UNKNOWN'
}

export function mapCricScoreToDto(
  match: CricScoreMatch,
  fetchedAt: Date,
): ProviderMatchDto {
  const teamA = str(match.t1)
  const teamB = str(match.t2)
  const dateTimeGMT = str(match.dateTimeGMT)
  // cricScore has no separate `date` field — the UTC date portion of
  // dateTimeGMT is the stable per-occurrence dedupe component.
  const matchDate = dateTimeGMT ? dateTimeGMT.slice(0, 10) : null
  const statusRaw = str(match.status) ?? str(match.ms)

  return {
    providerMatchId: String(match.id),
    matchDate,
    name: [teamA, teamB].filter(Boolean).join(' vs ') || str(match.status) || 'Unknown match',
    matchType: str(match.matchType),
    status: normalizeCricScoreStatus(str(match.ms)),
    statusRaw,
    venue: null, // not provided by cricScore
    date: matchDate,
    dateTimeGMT,
    teamA,
    teamB,
    teamAScore: str(match.t1s),
    teamBScore: str(match.t2s),
    tossWinner: null,
    tossChoice: null,
    matchWinner: null,
    matchStarted: false, // not provided — status enum carries the signal
    matchEnded: normalizeCricScoreStatus(str(match.ms)) === 'COMPLETED',
    seriesId: null, // `series` shape unconfirmed — not mapped
    innings: [], // scorecard detail comes from match_info ingestion
    source: 'cricScore',
    fetchedAt: fetchedAt.toISOString(),
  }
}
