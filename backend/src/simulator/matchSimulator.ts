// Live ball simulator. One delivery ~every 3s for a given match.
// Lifecycle guarantees:
//  - seq is allocated by the repository inside a locked transaction (never reused)
//  - a ball is broadcast ONLY after its row is committed
//  - innings advance automatically; after both innings of a cycle complete the
//    simulator starts the next cycle with ever-increasing innings/seq
//  - start() is idempotent per instance; getOrCreateSimulator guards process-wide

import type { PrismaClient } from '../generated/prisma/client.js'
import type { Ball } from '../generated/prisma/client.js'
import { createBallWithNextSeq } from '../repositories/ball.repository.js'
import {
  countLegalBalls,
  countWickets,
  isInningsComplete,
  isLegalDelivery,
  overPosition,
} from '../modules/scoring/engine.js'
import { settleCompletedOvers } from '../modules/predictions/settlementService.js'
import { generateCommentaryForBall } from '../modules/commentary/commentaryService.js'
import type { CommentaryProvider } from '../modules/commentary/commentaryProvider.js'
import type { Commentary } from '../generated/prisma/client.js'
import { BATSMEN, BOWLERS, generateDelivery } from './outcomes.js'

export interface SimulatorDeps {
  prisma: PrismaClient
  matchId: string
  broadcast: (matchId: string, ball: Ball) => void
  ballIntervalMs?: number
  rng?: () => number
  log?: (msg: string) => void
  /** Optional AI commentary — when absent, no commentary is generated. */
  commentaryProvider?: CommentaryProvider | null
  broadcastCommentary?: (matchId: string, commentary: Commentary) => void
}

export interface MatchSimulator {
  start(): void
  stop(): void
  tick(): Promise<Ball | null>
  readonly running: boolean
}

const DEFAULT_INTERVAL_MS = 3000

export function createMatchSimulator(deps: SimulatorDeps): MatchSimulator {
  const intervalMs = deps.ballIntervalMs ?? DEFAULT_INTERVAL_MS
  const rng = deps.rng ?? Math.random
  const log = deps.log ?? ((m: string) => console.log(`[simulator:${deps.matchId}]`, m))

  let timer: NodeJS.Timeout | null = null
  let inFlight = false
  let active = false

  interface InningsState {
    innings: number // absolute innings number for the next delivery
    legalBalls: number // legal deliveries already bowled in that innings
    oversPerInnings: number
    isNewInnings: boolean // true when no ball exists yet for `innings`
  }

  // Incremental innings state. The demo match is perpetual, so re-scanning
  // every ball row each tick is O(history) per delivery — quadratic over the
  // match's life. This simulator is the ONLY writer of `balls` for the match
  // (seq is advisory-locked), so state can be maintained in memory: computed
  // once from persisted balls on cold start (restart-safe), then updated per
  // committed ball in O(1). Any unexpected ball/innings mismatch discards the
  // cache and falls back to the full derivation.
  interface CachedInnings {
    innings: number
    legalBalls: number
    wickets: number
    oversPerInnings: number
    isNewInnings: boolean
  }
  let cachedInnings: CachedInnings | null = null

  /** Derive current innings purely from persisted balls — restart-safe. */
  async function currentInningsState(): Promise<InningsState> {
    if (cachedInnings) {
      const s = cachedInnings
      if (isInningsComplete(s.legalBalls, s.wickets, s.oversPerInnings)) {
        // Innings complete → next delivery opens a fresh innings.
        cachedInnings = {
          innings: s.innings + 1,
          legalBalls: 0,
          wickets: 0,
          oversPerInnings: s.oversPerInnings,
          isNewInnings: true,
        }
      }
      const c = cachedInnings
      return {
        innings: c.innings,
        legalBalls: c.legalBalls,
        oversPerInnings: c.oversPerInnings,
        isNewInnings: c.isNewInnings,
      }
    }

    const match = await deps.prisma.match.findUniqueOrThrow({ where: { id: deps.matchId } })
    const oversPerInnings = match.oversPerInnings ?? 20

    const balls = await deps.prisma.ball.findMany({
      where: { matchId: deps.matchId },
      orderBy: { seq: 'asc' },
      select: { innings: true, deliveryKind: true, wickets: true },
    })

    const inningsNumbers = [...new Set(balls.map((b) => b.innings))].sort((a, b) => a - b)
    const last = inningsNumbers.length > 0 ? inningsNumbers[inningsNumbers.length - 1] : 0

    let innings = last === 0 ? 1 : last
    let legalBalls = countLegalBalls(balls, innings)
    let wickets = countWickets(balls, innings)

    if (isInningsComplete(legalBalls, wickets, oversPerInnings)) {
      // Innings complete → next delivery starts a fresh innings (new cycle after 2).
      innings = last + 1
      legalBalls = 0
      wickets = 0
    }
    const isNewInnings = !inningsNumbers.includes(innings)

    cachedInnings = { innings, legalBalls, wickets, oversPerInnings, isNewInnings }

    return {
      innings,
      legalBalls,
      oversPerInnings,
      isNewInnings,
    }
  }

  /** Fold a committed ball into the cached innings state (O(1)). */
  function noteBallPersisted(ball: Ball): void {
    const s = cachedInnings
    if (!s || ball.innings !== s.innings) {
      // Unexpected write (e.g. external fixture) — recompute next tick.
      cachedInnings = null
      return
    }
    if (isLegalDelivery(ball.deliveryKind)) s.legalBalls += 1
    s.wickets += ball.wickets
    s.isNewInnings = false
  }

  async function tick(): Promise<Ball | null> {
    if (inFlight) return null
    inFlight = true
    try {
      const match = await deps.prisma.match.findUnique({ where: { id: deps.matchId } })
      if (!match) {
        log(`match "${deps.matchId}" not found — skipping tick`)
        return null
      }

      const { innings, legalBalls, isNewInnings } = await currentInningsState()
      const outcome = generateDelivery(rng)

      // Coordinates derive from legal balls bowled *before* this delivery.
      // Extras occupy the next legal slot's coordinates; seq is authoritative.
      const { over, ballInOver } = overPosition(legalBalls)

      // Rotate batters through the squad within an innings; bowlers per over.
      const batter = BATSMEN[legalBalls % BATSMEN.length]
      const bowler = BOWLERS[over % BOWLERS.length]

      const ball = await createBallWithNextSeq(deps.matchId, {
        innings,
        over,
        ballInOver,
        batter,
        bowler,
        runs: outcome.runs,
        extras: outcome.extras,
        wickets: outcome.wickets,
        deliveryKind: outcome.deliveryKind,
      })
      noteBallPersisted(ball)

      if (isNewInnings) {
        const cycle = Math.ceil(innings / 2)
        const inningsInCycle = ((innings - 1) % 2) + 1
        await deps.prisma.match.update({
          where: { id: deps.matchId },
          data: {
            currentInnings: inningsInCycle,
            status: 'LIVE',
            metadata: { cycle, absoluteInnings: innings },
          },
        })
        log(`innings transition → innings ${innings} (cycle ${cycle})`)
      }

      // Persisted first — only now is it safe to broadcast.
      deps.broadcast(deps.matchId, ball)

      // Settle completed overs asynchronously — never blocks persistence
      // or the WebSocket broadcast. Idempotent + concurrency-safe.
      void settleCompletedOvers(deps.matchId).catch((err) => {
        log(`settlement failed: ${err instanceof Error ? err.message : String(err)}`)
      })

      // AI commentary — fire-and-forget AFTER the ball is committed and
      // broadcast. A slow/failing Gemini call can never delay the next
      // delivery; the service itself never throws.
      if (deps.commentaryProvider) {
        void generateCommentaryForBall(ball, {
          prisma: deps.prisma,
          provider: deps.commentaryProvider,
          broadcast: deps.broadcastCommentary,
          log: (m) => log(`commentary: ${m}`),
        }).catch((err) => {
          log(`commentary task failed: ${err instanceof Error ? err.message : String(err)}`)
        })
      }

      return ball
    } catch (err) {
      // A failed write must never produce a broadcast event.
      log(`tick failed: ${err instanceof Error ? err.message : String(err)}`)
      return null
    } finally {
      inFlight = false
    }
  }

  function scheduleNext(): void {
    if (!active) return
    timer = setTimeout(() => {
      void tick().finally(scheduleNext)
    }, intervalMs)
  }

  return {
    get running() {
      return active
    },
    start() {
      if (active) return
      active = true
      scheduleNext()
      log(`started (every ${intervalMs}ms)`)
      // Restart recovery: settle any completed-but-unsettled overs that may
      // have accumulated while the process was down. Non-blocking.
      void settleCompletedOvers(deps.matchId).catch((err) => {
        log(`startup settlement failed: ${err instanceof Error ? err.message : String(err)}`)
      })
    },
    stop() {
      active = false
      if (timer) clearTimeout(timer)
      timer = null
      log('stopped')
    },
    tick,
  }
}

const simulators = new Map<string, MatchSimulator>()

/** Process-wide singleton per match — prevents duplicate simulator instances. */
export function getOrCreateSimulator(deps: SimulatorDeps): MatchSimulator {
  let sim = simulators.get(deps.matchId)
  if (!sim) {
    sim = createMatchSimulator(deps)
    simulators.set(deps.matchId, sim)
  }
  return sim
}
