// Prediction settlement — runs entirely on persisted ball records.
//
// An over is settleable when either:
//   a) it has 6 legal deliveries (NORMAL/BYE/LEG_BYE), or
//   b) the innings has ended (all-out or over limit) and it is the last over.
//
// Idempotency & concurrency: each prediction is settled with an atomic
// `updateMany({ id, status: 'PENDING' })` — only the first writer flips the
// row, so points can never be awarded twice even under concurrent settlers.

import { prisma } from '../../config/database.js'
import {
  PredictionBucket,
  PredictionStatus,
} from '../../generated/prisma/enums.js'
import type { Ball } from '../../generated/prisma/client.js'
import {
  ballTotalRuns,
  countLegalBalls,
  countWickets,
  isInningsComplete,
  isLegalDelivery,
} from '../scoring/engine.js'
import { bucketForRuns, pointsForPrediction } from './buckets.js'

export interface SettlementResult {
  settledOver: number
  innings: number
  totalRuns: number
  actualBucket: PredictionBucket
  predictionsSettled: number
}

/** Group balls by (innings, over) preserving seq order. */
function groupBallsByOver(balls: Ball[]): Map<string, Ball[]> {
  const map = new Map<string, Ball[]>()
  for (const b of balls) {
    const key = `${b.innings}:${b.over}`
    const list = map.get(key)
    if (list) list.push(b)
    else map.set(key, [b])
  }
  return map
}

/**
 * Settle every completed-but-unsettled over for a match.
 * Safe to call after every ball, on startup, or concurrently.
 */
export async function settleCompletedOvers(matchId: string): Promise<SettlementResult[]> {
  const match = await prisma.match.findUnique({
    where: { id: matchId },
    select: { oversPerInnings: true },
  })
  if (!match) return []
  const oversPerInnings = match.oversPerInnings ?? 20

  // Pending check FIRST: with no unsettled predictions (the common case —
  // this runs after every simulated ball) the expensive ball scan is
  // skipped entirely. Indexed on (matchId, status) via the match+over index.
  const pending = await prisma.prediction.findMany({
    where: { matchId, status: PredictionStatus.PENDING },
    select: { innings: true, over: true },
  })
  if (pending.length === 0) return []

  // Only innings that actually have pending predictions can contain a
  // settleable over — fetch balls for those innings only instead of the
  // match's entire (perpetual, ever-growing) history.
  const pendingInnings = [...new Set(pending.map((p) => p.innings))]
  const balls = await prisma.ball.findMany({
    where: { matchId, innings: { in: pendingInnings } },
    orderBy: { seq: 'asc' },
  })

  if (balls.length === 0) return []

  // Overs that still have PENDING predictions.
  const pendingKeys = new Set(pending.map((p) => `${p.innings}:${p.over}`))
  const byOver = groupBallsByOver(balls)

  // Innings-level completeness (all-out / over limit).
  const inningsNumbers = [...new Set(balls.map((b) => b.innings))]
  const inningsState = new Map<number, { legal: number; wickets: number; maxOver: number }>()
  for (const inn of inningsNumbers) {
    const innBalls = balls.filter((b) => b.innings === inn)
    inningsState.set(inn, {
      legal: countLegalBalls(innBalls, inn),
      wickets: countWickets(innBalls, inn),
      maxOver: Math.max(...innBalls.map((b) => b.over)),
    })
  }

  const results: SettlementResult[] = []

  for (const key of pendingKeys) {
    const [inningsStr, overStr] = key.split(':')
    const innings = Number(inningsStr)
    const over = Number(overStr)
    const overBalls = byOver.get(key) ?? []
    if (overBalls.length === 0) continue // over has no deliveries yet — not settleable

    const state = inningsState.get(innings)
    if (!state) continue

    const legalInOver = overBalls.filter((b) => isLegalDelivery(b.deliveryKind)).length
    const inningsEnded = isInningsComplete(state.legal, state.wickets, oversPerInnings)
    const isLastOver = over === state.maxOver

    const overComplete = legalInOver === 6 || (inningsEnded && isLastOver)
    if (!overComplete) continue

    const totalRuns = overBalls.reduce((s, b) => s + ballTotalRuns(b), 0)
    const actualBucket = bucketForRuns(totalRuns)

    const predictions = await prisma.prediction.findMany({
      where: {
        matchId,
        innings,
        over,
        status: PredictionStatus.PENDING,
      },
    })

    let settledCount = 0
    for (const p of predictions) {
      const points = pointsForPrediction(p.bucket, actualBucket)
      // Atomic guard: only the first concurrent settler flips PENDING → SETTLED.
      const res = await prisma.prediction.updateMany({
        where: { id: p.id, status: PredictionStatus.PENDING },
        data: { status: PredictionStatus.SETTLED, points },
      })
      settledCount += res.count
    }

    if (settledCount > 0) {
      results.push({
        settledOver: over,
        innings,
        totalRuns,
        actualBucket,
        predictionsSettled: settledCount,
      })
    }
  }

  return results
}
