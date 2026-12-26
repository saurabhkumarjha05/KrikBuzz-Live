import { useCallback, useEffect, useRef, useState } from 'react'
import {
  getBallTail,
  getCommentary,
  getMatchSummary,
  getMatchWsUrl,
  listMatches,
  LIVE_MATCH_ID,
} from '../../services/matches'
import type {
  BallDto,
  CommentaryDto,
  MatchSummaryResponse,
} from '../../types/match'
import { cacheScorecard, getCachedScorecard } from '../../lib/offlineCache'

export type ConnectionState =
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'disconnected'

export interface LiveMatchState {
  summary: MatchSummaryResponse | null
  /** Bounded tail of persisted balls, ascending by seq. */
  balls: BallDto[]
  commentaries: CommentaryDto[]
  venue: string | null
  connState: ConnectionState
  loading: boolean
  error: string | null
  /** True when showing the last cached scorecard (no live connection). */
  offline: boolean
  /** Timestamp of the cached data when offline, else null. */
  cachedAt: number | null
}

/** Retained ball window — covers any innings plus reconnect replay overlap. */
const KEEP_BALLS = 600
const MAX_COMMENTARY = 150
const SUMMARY_REFRESH_MS = 1200
const RECONNECT_BASE_MS = 800
const RECONNECT_MAX_MS = 15_000
const FATAL_CLOSE_CODES = new Set([4400, 4404])

interface WsBallEvent {
  type: 'ball'
  seq: number
  id: string
  matchId: string
  innings: number
  over: number
  ballInOver: number
  batter: string
  bowler: string
  runs: number
  extras: number
  totalRuns: number
  wickets: number
  deliveryKind: BallDto['deliveryKind']
  bowledAt: string
}

interface WsCommentaryEvent {
  type: 'commentary'
  commentary: CommentaryDto
}

interface WsErrorEvent {
  type: 'error'
  code: string
  message?: string
}

type WsEvent = WsBallEvent | WsCommentaryEvent | WsErrorEvent | { type: string }

/**
 * Live match data: REST bootstrap (summary + bounded ball tail +
 * commentary) then a single WebSocket for ball/commentary events.
 *
 * Sequence safety:
 *  - REST establishes `lastSeq` = newest persisted seq.
 *  - WS connects with `since = oldestRetainedSeq - 1`, so the server's
 *    bounded replay refills the retained window (deduped client-side) and
 *    any balls bowled during the REST→WS gap.
 *  - Every accepted ball bumps `lastSeq`; reconnects resume from it, so
 *    missed balls are replayed by the server in order before live events.
 *  - Dedupe is by seq membership (bounded set), not just `> lastSeq`, so
 *    duplicate/replayed deliveries can never double-render.
 */
export function useLiveMatch(matchId = LIVE_MATCH_ID) {
  const [state, setState] = useState<LiveMatchState>({
    summary: null,
    balls: [],
    commentaries: [],
    venue: null,
    connState: 'connecting',
    loading: true,
    error: null,
    offline: false,
    cachedAt: null,
  })

  const wsRef = useRef<WebSocket | null>(null)
  const lastSeqRef = useRef(0)
  const seenSeqsRef = useRef(new Set<number>())
  const ballsRef = useRef<BallDto[]>([])
  const summaryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const attemptRef = useRef(0)
  const genRef = useRef(0)
  const cancelledRef = useRef(false)
  const connectRef = useRef<() => void>(() => {})

  const refreshSummary = useCallback(async () => {
    try {
      const summary = await getMatchSummary(matchId)
      if (cancelledRef.current) return
      setState((s) => ({ ...s, summary, offline: false, cachedAt: null }))
      // Snapshot for offline viewing — safe GET data only, never mutations.
      cacheScorecard(matchId, summary, ballsRef.current)
    } catch {
      // Score refresh is best-effort; the next ball event retries.
    }
  }, [matchId])

  const scheduleSummaryRefresh = useCallback(() => {
    if (summaryTimerRef.current) clearTimeout(summaryTimerRef.current)
    summaryTimerRef.current = setTimeout(() => void refreshSummary(), SUMMARY_REFRESH_MS)
  }, [refreshSummary])

  const acceptBall = useCallback((ball: BallDto) => {
    const seen = seenSeqsRef.current
    if (seen.has(ball.seq)) return
    seen.add(ball.seq)
    if (seen.size > 5000) {
      // Trim oldest entries — seqs are monotonic so a full rebuild is safe.
      const keepFrom = ball.seq - 2000
      for (const s of seen) if (s < keepFrom) seen.delete(s)
    }
    if (ball.seq > lastSeqRef.current) lastSeqRef.current = ball.seq
    setState((s) => {
      const next = [...s.balls, ball]
      next.sort((a, b) => a.seq - b.seq)
      const kept = next.slice(-KEEP_BALLS)
      ballsRef.current = kept
      return { ...s, balls: kept }
    })
    scheduleSummaryRefresh()
  }, [scheduleSummaryRefresh])

  const handleMessage = useCallback(
    (raw: string) => {
      let event: WsEvent
      try {
        event = JSON.parse(raw) as WsEvent
      } catch {
        return
      }
      if (event.type === 'ball') {
        const b = event as WsBallEvent
        acceptBall({
          seq: b.seq,
          id: b.id,
          matchId: b.matchId,
          innings: b.innings,
          over: b.over,
          ballInOver: b.ballInOver,
          batter: b.batter,
          bowler: b.bowler,
          runs: b.runs,
          extras: b.extras,
          totalRuns: b.totalRuns,
          wickets: b.wickets,
          deliveryKind: b.deliveryKind,
          bowledAt: b.bowledAt,
        })
      } else if (event.type === 'commentary') {
        const c = (event as WsCommentaryEvent).commentary
        setState((s) => {
          if (s.commentaries.some((x) => x.id === c.id)) return s
          return { ...s, commentaries: [...s.commentaries, c].slice(-MAX_COMMENTARY) }
        })
      } else if (event.type === 'error') {
        const code = (event as WsErrorEvent).code
        if (code === 'MATCH_NOT_FOUND' || code === 'INVALID_PARAMS') {
          setState((s) => ({ ...s, connState: 'disconnected' }))
        }
      }
      // 'chat' events are owned by the Fan Chat screen — ignored here.
    },
    [acceptBall],
  )

  const connect = useCallback(() => {
    if (cancelledRef.current) return
    const gen = ++genRef.current
    wsRef.current?.close()

    const oldest = seenSeqsRef.current.size
      ? Math.min(...seenSeqsRef.current)
      : lastSeqRef.current + 1
    // Replay from just before the oldest retained ball so the gap between
    // REST bootstrap and WS open is covered; dedupe drops the overlap.
    const since = Math.max(0, oldest - 1)

    setState((s) => ({
      ...s,
      connState: attemptRef.current === 0 ? 'connecting' : 'reconnecting',
    }))

    const ws = new WebSocket(getMatchWsUrl(matchId, since))
    wsRef.current = ws

    ws.onopen = () => {
      if (gen !== genRef.current) return
      attemptRef.current = 0
      setState((s) => ({ ...s, connState: 'connected' }))
    }
    ws.onmessage = (e) => {
      if (gen === genRef.current) handleMessage(String(e.data))
    }
    ws.onclose = (e) => {
      if (gen !== genRef.current || cancelledRef.current) return
      wsRef.current = null
      if (FATAL_CLOSE_CODES.has(e.code)) {
        setState((s) => ({ ...s, connState: 'disconnected' }))
        return
      }
      attemptRef.current += 1
      const delay = Math.min(
        RECONNECT_MAX_MS,
        RECONNECT_BASE_MS * 2 ** (attemptRef.current - 1),
      ) + Math.random() * 300
      setState((s) => ({ ...s, connState: 'reconnecting' }))
      reconnectTimerRef.current = setTimeout(() => connectRef.current(), delay)
    }
    ws.onerror = () => {
      // onclose follows — reconnect logic lives there.
    }
  }, [handleMessage, matchId])

  const bootstrap = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: null }))
    try {
      const [summary, commentaries, tail] = await Promise.all([
        getMatchSummary(matchId),
        getCommentary(matchId, 50),
        getBallTail(matchId, KEEP_BALLS),
      ])
      if (cancelledRef.current) return

      const retained = tail.balls
      lastSeqRef.current = tail.maxSeq
      seenSeqsRef.current = new Set(retained.map((b) => b.seq))
      ballsRef.current = retained
      cacheScorecard(matchId, summary, retained)

      setState((s) => ({
        ...s,
        summary,
        balls: retained,
        commentaries,
        loading: false,
        error: null,
      }))

      // Venue is only exposed by the match-list endpoint — best-effort.
      void listMatches()
        .then((matches) => {
          if (cancelledRef.current) return
          const entry = matches.find((m) => m.match.id === matchId)
          if (entry?.match.venue) {
            setState((s) => ({ ...s, venue: entry.match.venue }))
          }
        })
        .catch(() => {})

      connect()
    } catch {
      if (cancelledRef.current) return
      // Offline fallback: serve the last cached scorecard, clearly marked
      // stale — never presented as live.
      const cached = getCachedScorecard(matchId)
      if (cached?.summary) {
        setState((s) => ({
          ...s,
          summary: cached.summary as MatchSummaryResponse,
          balls: (cached.balls as BallDto[]) ?? [],
          loading: false,
          error: null,
          offline: true,
          cachedAt: cached.savedAt,
        }))
        return
      }
      setState((s) => ({
        ...s,
        loading: false,
        error: 'Could not load match data. Check your connection and retry.',
      }))
    }
  }, [connect, matchId])

  useEffect(() => {
    connectRef.current = connect
  }, [connect])

  useEffect(() => {
    cancelledRef.current = false
    // Defer bootstrap so its initial setState never runs synchronously
    // inside the effect body.
    const kickoff = setTimeout(() => void bootstrap(), 0)
    return () => {
      cancelledRef.current = true
      clearTimeout(kickoff)
      genRef.current += 1
      if (summaryTimerRef.current) clearTimeout(summaryTimerRef.current)
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current)
      wsRef.current?.close()
      wsRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchId])

  const reconnect = useCallback(() => {
    attemptRef.current = 0
    if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current)
    connect()
  }, [connect])

  return { ...state, reload: bootstrap, reconnect }
}
