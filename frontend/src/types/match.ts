// Match API contract types — mirror backend scoring engine + routes exactly.

export type MatchStatus = 'SCHEDULED' | 'LIVE' | 'COMPLETED' | 'ABANDONED' | 'ARCHIVED'

export type DeliveryKind = 'NORMAL' | 'WIDE' | 'NO_BALL' | 'BYE' | 'LEG_BYE'

export interface MatchInfo {
  id: string
  teamOne: string
  teamTwo: string
  status: MatchStatus
  oversPerInnings: number | null
  currentInnings: number
}

export interface InningsScore {
  innings: number
  battingTeam: 'teamOne' | 'teamTwo'
  runs: number
  wickets: number
  legalBalls: number
  overs: number
  /** e.g. "12.3" — overs.balls broadcast format */
  oversDisplay: string
  runRate: number
  isComplete: boolean
  /** Set for second innings of a cycle: opponent total + 1 */
  target: number | null
}

export interface MatchScore {
  innings: InningsScore[]
  currentInnings: number
  current: InningsScore | null
}

// GET /api/matches/:id/summary
export interface MatchSummaryResponse {
  match: MatchInfo
  score: MatchScore
}

// GET /api/matches/:id/balls?since=<seq>
export interface BallDto {
  seq: number
  id: string
  matchId: string
  innings: number
  /** 0-based over index within the innings */
  over: number
  /** 1-based slot within the over (extras share the next legal slot) */
  ballInOver: number
  batter: string
  bowler: string
  runs: number
  extras: number
  totalRuns: number
  wickets: number
  deliveryKind: DeliveryKind
  bowledAt: string
}

export interface BallsResponse {
  balls: BallDto[]
}

// GET /api/matches/:id/balls/tail?take=<n>
export interface BallTailResponse {
  balls: BallDto[]
  /** Highest seq in the match — pass to getBallsSince for incremental fetches. */
  maxSeq: number
}

// GET /api/matches/:id/commentary?limit=<n>
export interface CommentaryDto {
  id: string
  ballId: string
  matchId: string
  text: string
  createdAt: string
}

export interface CommentaryResponse {
  commentaries: CommentaryDto[]
}

// GET /api/matches — match list with compact score snapshot.
export interface MatchListEntry {
  match: {
    id: string
    teamOne: string
    teamTwo: string
    venue: string | null
    status: MatchStatus
    scheduledStart: string | null
    oversPerInnings: number | null
    currentInnings: number
    createdAt: string
  }
  score: {
    currentInnings: number
    current: InningsScore
  }
}

export interface MatchListResponse {
  matches: MatchListEntry[]
}
