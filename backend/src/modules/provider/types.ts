// Normalized provider-match contract. Everything downstream (persistence,
// REST responses, frontend) uses this shape — provider payload quirks are
// absorbed by the mappers, never leak past them.

export type ProviderMatchStatus = 'SCHEDULED' | 'LIVE' | 'COMPLETED' | 'UNKNOWN'

export type ProviderSnapshotSource =
  | 'matches'
  | 'cricScore'
  | 'current_matches'
  | 'match_info'
  | 'match_scorecard'

/** Batting figures from a scorecard innings — mapped only from confirmed
 * match_info fields (batsman, dismissal, bowler, catcher, r, b, 4s, 6s, sr). */
export interface ProviderBatsmanDto {
  name: string
  dismissal: string | null
  bowler: string | null
  runs: number | null
  balls: number | null
  fours: number | null
  sixes: number | null
  strikeRate: number | null
}

/** Bowling figures — confirmed fields (bowler, o, m, r, w, nb, wd, eco). */
export interface ProviderBowlerDto {
  name: string
  overs: string | null
  maidens: number | null
  runs: number | null
  wickets: number | null
  noBalls: number | null
  wides: number | null
  economy: number | null
}

export interface ProviderInningsDto {
  /** 1-based innings number as reported by the provider. */
  inning: number
  battingTeam: string | null
  runs: number | null
  wickets: number | null
  /** Overs display exactly as the provider reports it (e.g. "19.3"). */
  overs: string | null
  runRate: number | null
  /** Player figures — only populated from detailed scorecard sources
   * (match_info / match_scorecard). Empty for summary sources. */
  batting?: ProviderBatsmanDto[]
  bowling?: ProviderBowlerDto[]
}

export interface ProviderMatchDto {
  /** Provider's own match id (cricapi `data.id`), stringified. */
  providerMatchId: string
  /** Provider `date` field, verbatim — part of the dedupe key. */
  matchDate: string | null
  name: string
  matchType: string | null
  status: ProviderMatchStatus
  /** Provider's raw status string, preserved for debugging/display. */
  statusRaw: string | null
  venue: string | null
  date: string | null
  dateTimeGMT: string | null
  teamA: string | null
  teamB: string | null
  /**
   * Raw provider score strings (e.g. cricScore `t1s`/`t2s`) — displayed
   * verbatim, never parsed into structured innings. Null when the source
   * doesn't provide them (match_info carries structured innings instead).
   */
  teamAScore: string | null
  teamBScore: string | null
  tossWinner: string | null
  tossChoice: string | null
  matchWinner: string | null
  matchStarted: boolean
  matchEnded: boolean
  seriesId: number | null
  /** Scorecard-level innings summaries. Empty when no scorecard is available. */
  innings: ProviderInningsDto[]
  source: ProviderSnapshotSource
  /** ISO timestamp of the provider fetch that produced this snapshot. */
  fetchedAt: string
}

/** API list item — the DTO plus freshness metadata computed at read time. */
export interface ProviderMatchListItem extends ProviderMatchDto {
  /** True when the newest snapshot is older than the staleness threshold. */
  stale: boolean
  /** Age of the newest snapshot in milliseconds. */
  ageMs: number
}
