import api from '../lib/api'
import type {
  BallDto,
  BallTailResponse,
  BallsResponse,
  CommentaryDto,
  CommentaryResponse,
  MatchListResponse,
  MatchSummaryResponse,
} from '../types/match'

/** The only live match seeded by the backend (prisma/seed.ts). */
export const LIVE_MATCH_ID = 'demo'

export async function getMatchSummary(matchId: string): Promise<MatchSummaryResponse> {
  const { data } = await api.get<MatchSummaryResponse>(`/matches/${matchId}/summary`)
  return data
}

export async function getBallsSince(matchId: string, since = 0): Promise<BallDto[]> {
  const { data } = await api.get<BallsResponse>(`/matches/${matchId}/balls`, {
    params: { since },
  })
  return data.balls
}

export interface BallTail {
  /** Newest `keep` balls in ascending seq order. */
  balls: BallDto[]
  /** Highest seq observed — pass back to getBallsSince for incremental fetches. */
  maxSeq: number
}

/**
 * Newest `keep` balls via the bounded tail endpoint — a single request
 * regardless of how large the (perpetual) match history grows.
 */
export async function getBallTail(matchId: string, keep = 50): Promise<BallTail> {
  const { data } = await api.get<BallTailResponse>(`/matches/${matchId}/balls/tail`, {
    params: { take: keep },
  })
  return { balls: data.balls, maxSeq: data.maxSeq }
}

export async function getCommentary(matchId: string, limit = 20): Promise<CommentaryDto[]> {
  const { data } = await api.get<CommentaryResponse>(`/matches/${matchId}/commentary`, {
    params: { limit },
  })
  return data.commentaries
}

export async function listMatches(): Promise<MatchListResponse['matches']> {
  const { data } = await api.get<MatchListResponse>('/matches')
  return data.matches
}

/**
 * WebSocket URL for the live-match feed. The API base URL is reused so
 * VITE_API_URL keeps working; '/api' is stripped and the scheme upgraded.
 */
export function getMatchWsUrl(matchId: string, since: number): string {
  const configured = import.meta.env.VITE_WS_URL as string | undefined
  if (configured) {
    const sep = configured.includes('?') ? '&' : '?'
    return `${configured}${sep}matchId=${encodeURIComponent(matchId)}&since=${since}`
  }
  const base = api.defaults.baseURL ?? '/api'
  let origin: string
  if (/^https?:\/\//.test(base)) {
    origin = base.replace(/^http/, 'ws').replace(/\/api\/?$/, '')
  } else {
    const scheme = window.location.protocol === 'https:' ? 'wss' : 'ws'
    origin = `${scheme}://${window.location.host}`
  }
  return `${origin}/ws?matchId=${encodeURIComponent(matchId)}&since=${since}`
}
