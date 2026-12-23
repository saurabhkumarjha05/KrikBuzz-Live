// Mirrors backend/src/modules/provider/types.ts — normalized provider DTO.

export type ProviderMatchStatus = 'SCHEDULED' | 'LIVE' | 'COMPLETED' | 'UNKNOWN'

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
  inning: number
  battingTeam: string | null
  runs: number | null
  wickets: number | null
  overs: string | null
  runRate: number | null
  batting?: ProviderBatsmanDto[]
  bowling?: ProviderBowlerDto[]
}

export interface ProviderMatchDto {
  providerMatchId: string
  matchDate: string | null
  name: string
  matchType: string | null
  status: ProviderMatchStatus
  statusRaw: string | null
  venue: string | null
  date: string | null
  dateTimeGMT: string | null
  teamA: string | null
  teamB: string | null
  /** Raw provider score strings (e.g. "120/4") — shown verbatim. */
  teamAScore?: string | null
  teamBScore?: string | null
  tossWinner: string | null
  tossChoice: string | null
  matchWinner: string | null
  matchStarted: boolean
  matchEnded: boolean
  seriesId: number | null
  innings: ProviderInningsDto[]
  source: 'matches' | 'cricScore' | 'current_matches' | 'match_info' | 'match_scorecard'
  fetchedAt: string
}

export interface ProviderMatchListItem extends ProviderMatchDto {
  stale: boolean
  ageMs: number
}
