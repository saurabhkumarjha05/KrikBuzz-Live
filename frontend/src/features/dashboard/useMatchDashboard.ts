import { useCallback, useEffect, useRef, useState } from 'react'
import {
  getBallTail,
  getBallsSince,
  getCommentary,
  getMatchSummary,
  LIVE_MATCH_ID,
} from '../../services/matches'
import type { BallDto, CommentaryDto, MatchSummaryResponse } from '../../types/match'

export interface DashboardData {
  summary: MatchSummaryResponse
  /** Tail of persisted balls (ascending by seq) — covers recent deliveries. */
  balls: BallDto[]
  commentaries: CommentaryDto[]
}

interface State {
  data: DashboardData | null
  loading: boolean
  error: string | null
}

const POLL_INTERVAL_MS = 15_000
/** Retained tail — far more than the ~6 deliveries the cards render. */
const TAIL_KEEP = 60

/**
 * Fetches summary + ball tail + recent AI commentary for the live match.
 * Polls every 15s — modest cadence for a dashboard; the Live Match Centre
 * owns the real-time WebSocket experience.
 *
 * Ball history is fetched incrementally: the first load pages to the end of
 * the (unbounded, ascending-only) balls endpoint via getBallTail, and later
 * polls only request seq > maxSeq — so cost stays flat as the perpetual
 * demo match grows instead of re-downloading thousands of old deliveries.
 */
export function useMatchDashboard(matchId = LIVE_MATCH_ID) {
  const [state, setState] = useState<State>({ data: null, loading: true, error: null })
  const requestSeq = useRef(0)
  const maxSeqRef = useRef(0)
  const tailRef = useRef<BallDto[]>([])

  const load = useCallback(async () => {
    const seq = ++requestSeq.current
    try {
      const [summary, commentaries] = await Promise.all([
        getMatchSummary(matchId),
        getCommentary(matchId, 20),
      ])

      let balls: BallDto[]
      if (maxSeqRef.current === 0) {
        const tail = await getBallTail(matchId, TAIL_KEEP)
        tailRef.current = tail.balls
        maxSeqRef.current = tail.maxSeq
        balls = tail.balls
      } else {
        const fresh = await getBallsSince(matchId, maxSeqRef.current)
        if (fresh.length > 0) {
          maxSeqRef.current = fresh[fresh.length - 1]!.seq
          tailRef.current = [...tailRef.current, ...fresh].slice(-TAIL_KEEP)
        }
        balls = tailRef.current
      }

      if (seq !== requestSeq.current) return
      setState({ data: { summary, balls, commentaries }, loading: false, error: null })
    } catch {
      if (seq !== requestSeq.current) return
      setState((s) => ({
        data: s.data,
        loading: false,
        error: 'Could not load match data. Check your connection and retry.',
      }))
    }
  }, [matchId])

  useEffect(() => {
    // Defer the first fetch so setState never runs synchronously in the effect.
    const kickoff = setTimeout(() => void load(), 0)
    const timer = setInterval(() => void load(), POLL_INTERVAL_MS)
    return () => {
      clearTimeout(kickoff)
      clearInterval(timer)
    }
  }, [load])

  return { ...state, reload: load }
}
