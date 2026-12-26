// Ball persistence. Sequence numbers are allocated inside a transaction
// guarded by a per-match PostgreSQL advisory lock, so concurrent writers
// can never produce duplicate seq values — including across restarts, since
// MAX(seq) is read from the table itself.

import { prisma } from '../config/database.js'
import type { Ball } from '../generated/prisma/client.js'
import type { DeliveryKind } from '../generated/prisma/enums.js'

export interface NewBallData {
  innings: number
  over: number
  ballInOver: number
  batter: string
  bowler: string
  runs: number
  extras: number
  wickets: number
  deliveryKind: DeliveryKind
  bowledAt?: Date
}

/**
 * Persist a ball with the next strictly-increasing seq for the match.
 * The advisory xact lock serializes seq allocation per match; the unique
 * (matchId, seq) constraint is the final guard.
 */
export async function createBallWithNextSeq(
  matchId: string,
  data: NewBallData,
): Promise<Ball> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${matchId}))`

    const agg = await tx.ball.aggregate({
      where: { matchId },
      _max: { seq: true },
    })
    const seq = (agg._max.seq ?? 0) + 1

    return tx.ball.create({
      data: {
        matchId,
        seq,
        innings: data.innings,
        over: data.over,
        ballInOver: data.ballInOver,
        batter: data.batter,
        bowler: data.bowler,
        runs: data.runs,
        extras: data.extras,
        wickets: data.wickets,
        deliveryKind: data.deliveryKind,
        bowledAt: data.bowledAt ?? new Date(),
      },
    })
  })
}

export async function getBallsSince(
  matchId: string,
  sinceSeq: number,
  take = 1000,
): Promise<Ball[]> {
  return prisma.ball.findMany({
    where: { matchId, seq: { gt: sinceSeq } },
    orderBy: { seq: 'asc' },
    take,
  })
}

/**
 * Newest `take` balls for a match in ascending seq order — the bounded
 * alternative to paging the entire history just to reach the tail.
 * Uses the (matchId, seq) unique index; O(take log n).
 */
export async function getBallTail(
  matchId: string,
  take: number,
): Promise<Ball[]> {
  const rows = await prisma.ball.findMany({
    where: { matchId },
    orderBy: { seq: 'desc' },
    take,
  })
  rows.reverse()
  return rows
}
