import { useCallback, useEffect, useRef, useState } from 'react'
import {
  getBallTail,
  getBallsSince,
  getMatchSummary,
  listMatches,
  LIVE_MATCH_ID,
} from '../../services/matches'
import { getHealth, getRecentCommentary } from '../../services/system'
import type { HealthResponse } from '../../services/system'
import type { BallDto, CommentaryDto, MatchListEntry, MatchSummaryResponse } from '../../types/match'

const POLL_MS = 15_000
const RECENT_BALLS_SHOWN = 12
/** Retained tail — covers the table plus overlap between polls. */
const TAIL_KEEP = 40

export interface AdminData {
  health: HealthResponse | null
  healthError: boolean
  matches: MatchListEntry[]
  summary: MatchSummaryResponse | null
  recentBalls: BallDto[]
  commentary: CommentaryDto[]
}

/**
 * Admin dashboard data — health + match list + live summary + recent
 * deliveries/commentary. Polls on a modest interval for live monitoring.
 *
 * Ball history is fetched incrementally (first load pages to the tail via
 * getBallTail, later polls fetch only seq > maxSeq) so polling cost stays
 * flat as the perpetual demo match accumulates deliveries.
 */
export function useAdminDashboard() {
  const [data, setData] = useState<AdminData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const reqRef = useRef(0)
  const maxSeqRef = useRef(0)
  const tailRef = useRef<BallDto[]>([])

  /** Newest RECENT_BALLS_SHOWN balls, newest-first — the table's order. */
  const loadBallTail = useCallback(async (): Promise<BallDto[]> => {
    if (maxSeqRef.current === 0) {
      const tail = await getBallTail(LIVE_MATCH_ID, TAIL_KEEP)
      tailRef.current = tail.balls
      maxSeqRef.current = tail.maxSeq
    } else {
      const fresh = await getBallsSince(LIVE_MATCH_ID, maxSeqRef.current)
      if (fresh.length > 0) {
        maxSeqRef.current = fresh[fresh.length - 1]!.seq
        tailRef.current = [...tailRef.current, ...fresh].slice(-TAIL_KEEP)
      }
    }
    return tailRef.current.slice(-RECENT_BALLS_SHOWN).reverse()
  }, [])

  const load = useCallback(async () => {
    const req = ++reqRef.current
    try {
      const [healthRes, matchesRes, summaryRes, ballsRes, commentaryRes] =
        await Promise.allSettled([
          getHealth(),
          listMatches(),
          getMatchSummary(LIVE_MATCH_ID),
          loadBallTail(),
          getRecentCommentary(LIVE_MATCH_ID, 20),
        ])
      if (req !== reqRef.current) return

      const health = healthRes.status === 'fulfilled' ? healthRes.value : null
      const matches = matchesRes.status === 'fulfilled' ? matchesRes.value : []
      const summary = summaryRes.status === 'fulfilled' ? summaryRes.value : null
      const recentBalls = ballsRes.status === 'fulfilled' ? ballsRes.value : []
      const commentary = commentaryRes.status === 'fulfilled' ? commentaryRes.value : []

      const allFailed =
        healthRes.status === 'rejected' &&
        matchesRes.status === 'rejected' &&
        summaryRes.status === 'rejected'
      if (allFailed) {
        setError('Could not reach the backend API. Check that the server is running.')
      } else {
        setError(null)
      }
      setData({
        health,
        healthError: healthRes.status === 'rejected',
        matches,
        summary,
        recentBalls,
        commentary,
      })
    } finally {
      if (req === reqRef.current) setLoading(false)
    }
  }, [loadBallTail])

  useEffect(() => {
    const kickoff = setTimeout(() => void load(), 0)
    const timer = setInterval(() => void load(), POLL_MS)
    return () => {
      clearTimeout(kickoff)
      clearInterval(timer)
    }
  }, [load])

  return { data, loading, error, reload: load }
}
