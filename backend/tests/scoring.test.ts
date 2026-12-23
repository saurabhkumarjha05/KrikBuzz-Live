// Pure scoring-engine unit tests — no database required.
import { describe, expect, it } from 'vitest'
import { DeliveryKind } from '../src/generated/prisma/enums.js'
import {
  ballTotalRuns,
  countLegalBalls,
  countWickets,
  deriveMatchScore,
  isInningsComplete,
  isLegalDelivery,
  MAX_WICKETS_PER_INNINGS,
  overPosition,
  type BallRecord,
} from '../src/modules/scoring/engine.js'

function ball(partial: Partial<BallRecord> & { seq: number }): BallRecord {
  return {
    innings: 1,
    over: 0,
    ballInOver: 1,
    runs: 0,
    extras: 0,
    wickets: 0,
    deliveryKind: DeliveryKind.NORMAL,
    ...partial,
  }
}

describe('delivery legality', () => {
  it('treats NORMAL, BYE and LEG_BYE as legal deliveries', () => {
    expect(isLegalDelivery(DeliveryKind.NORMAL)).toBe(true)
    expect(isLegalDelivery(DeliveryKind.BYE)).toBe(true)
    expect(isLegalDelivery(DeliveryKind.LEG_BYE)).toBe(true)
  })

  it('treats WIDE and NO_BALL as illegal deliveries', () => {
    expect(isLegalDelivery(DeliveryKind.WIDE)).toBe(false)
    expect(isLegalDelivery(DeliveryKind.NO_BALL)).toBe(false)
  })
})

describe('run accounting', () => {
  it('sums bat runs and extras for team totals', () => {
    expect(ballTotalRuns({ runs: 4, extras: 0 })).toBe(4)
    expect(ballTotalRuns({ runs: 1, extras: 1 })).toBe(2) // bat run on a no-ball
    expect(ballTotalRuns({ runs: 0, extras: 3 })).toBe(3) // three byes
  })

  it('counts only legal deliveries toward the over', () => {
    const balls = [
      ball({ seq: 1, deliveryKind: DeliveryKind.NORMAL }),
      ball({ seq: 2, deliveryKind: DeliveryKind.WIDE, extras: 1 }),
      ball({ seq: 3, deliveryKind: DeliveryKind.NO_BALL, extras: 1 }),
      ball({ seq: 4, deliveryKind: DeliveryKind.BYE, extras: 2 }),
      ball({ seq: 5, deliveryKind: DeliveryKind.LEG_BYE, extras: 1 }),
    ]
    // 3 legal (NORMAL, BYE, LEG_BYE); wides/no-ball excluded.
    expect(countLegalBalls(balls, 1)).toBe(3)
  })
})

describe('over coordinates', () => {
  it('maps legal-ball counts to 0-based overs and 1-based ball-in-over', () => {
    expect(overPosition(0)).toEqual({ over: 0, ballInOver: 1 })
    expect(overPosition(5)).toEqual({ over: 0, ballInOver: 6 })
    expect(overPosition(6)).toEqual({ over: 1, ballInOver: 1 })
    expect(overPosition(17)).toEqual({ over: 2, ballInOver: 6 })
    expect(overPosition(18)).toEqual({ over: 3, ballInOver: 1 })
  })
})

describe('innings derivation', () => {
  it('computes runs, wickets, overs display and run rate', () => {
    const balls = [
      ball({ seq: 1, runs: 4 }),
      ball({ seq: 2, runs: 1, extras: 1, deliveryKind: DeliveryKind.NO_BALL }),
      ball({ seq: 3, extras: 2, deliveryKind: DeliveryKind.BYE }),
      ball({ seq: 4, runs: 6, wickets: 1 }),
      ball({ seq: 5, deliveryKind: DeliveryKind.WIDE, extras: 1 }),
    ]
    const score = deriveMatchScore(balls, 20)
    const inn = score.innings.find((i) => i.innings === 1)!

    // runs: 4 + (1+1) + 2 + 6 + (0+1 wide) = 15 ; wickets 1 ; legal: seq 1,3,4 = 3
    expect(inn.runs).toBe(15)
    expect(inn.wickets).toBe(1)
    expect(inn.legalBalls).toBe(3)
    expect(inn.oversDisplay).toBe('0.3')
    expect(inn.runRate).toBeCloseTo((15 * 6) / 3)
    expect(inn.isComplete).toBe(false)
    expect(score.currentInnings).toBe(1)
  })

  it('marks an innings complete at the 20-over (120 legal ball) limit', () => {
    const balls: BallRecord[] = Array.from({ length: 120 }, (_, i) =>
      ball({ seq: i + 1, runs: 1 }),
    )
    const score = deriveMatchScore(balls, 20)
    const inn1 = score.innings.find((i) => i.innings === 1)!
    expect(inn1.isComplete).toBe(true)
    expect(inn1.legalBalls).toBe(120)
    expect(inn1.oversDisplay).toBe('20.0')
    // Next innings becomes current.
    expect(score.currentInnings).toBe(2)
  })

  it('does not count extras toward the over limit', () => {
    // 120 legal + 30 wides still equals exactly 20 overs.
    const balls: BallRecord[] = [
      ...Array.from({ length: 120 }, (_, i) => ball({ seq: i + 1, runs: 1 })),
      ...Array.from({ length: 30 }, (_, i) =>
        ball({ seq: 121 + i, deliveryKind: DeliveryKind.WIDE, extras: 1 }),
      ),
    ]
    const inn1 = deriveMatchScore(balls, 20).innings.find((i) => i.innings === 1)!
    expect(inn1.legalBalls).toBe(120)
    expect(inn1.isComplete).toBe(true)
  })

  it('sets a target for the second innings of a cycle', () => {
    const balls: BallRecord[] = [
      ...Array.from({ length: 120 }, (_, i) => ball({ seq: i + 1, innings: 1, runs: 1 })),
      ball({ seq: 121, innings: 2, runs: 10 }),
    ]
    const score = deriveMatchScore(balls, 20)
    const inn2 = score.innings.find((i) => i.innings === 2)!
    expect(inn2.target).toBe(121) // 120 runs + 1
    expect(inn2.battingTeam).toBe('teamTwo')
  })
})

describe('all-out innings', () => {
  it('completes an innings at 10 wickets even before the over limit', () => {
    expect(isInningsComplete(30, 10, 20)).toBe(true)
    expect(isInningsComplete(30, 9, 20)).toBe(false)
    expect(isInningsComplete(119, 9, 20)).toBe(false)
    expect(isInningsComplete(120, 0, 20)).toBe(true) // over limit still works
    expect(MAX_WICKETS_PER_INNINGS).toBe(10)
  })

  it('counts wickets per innings for completion checks', () => {
    const balls = [
      ball({ seq: 1, innings: 1, wickets: 1 }),
      ball({ seq: 2, innings: 1, wickets: 1 }),
      ball({ seq: 3, innings: 2, wickets: 1 }),
    ]
    expect(countWickets(balls, 1)).toBe(2)
    expect(countWickets(balls, 2)).toBe(1)
  })

  it('marks an all-out innings complete in derived score', () => {
    const balls: BallRecord[] = Array.from({ length: 10 }, (_, i) =>
      ball({ seq: i + 1, wickets: 1 }),
    )
    const score = deriveMatchScore(balls, 20)
    const inn1 = score.innings.find((i) => i.innings === 1)!
    expect(inn1.wickets).toBe(10)
    expect(inn1.isComplete).toBe(true)
    expect(inn1.legalBalls).toBe(10) // only 10 legal balls bowled
    expect(score.currentInnings).toBe(2)
  })
})
