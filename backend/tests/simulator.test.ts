// Simulator integration tests — run against the real Neon database.
// Each test uses an isolated match id and cleans up afterwards.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { prisma } from '../src/config/database.js'
import { DeliveryKind, MatchStatus } from '../src/generated/prisma/enums.js'
import { createMatchSimulator } from '../src/simulator/matchSimulator.js'

const MATCH_ID = `test-sim-${Date.now()}`
const log = () => {}

async function cleanup() {
  await prisma.match.deleteMany({ where: { id: MATCH_ID } })
}

beforeAll(async () => {
  await cleanup()
  await prisma.match.create({
    data: {
      id: MATCH_ID,
      teamOne: 'Test A',
      teamTwo: 'Test B',
      status: MatchStatus.LIVE,
      oversPerInnings: 20,
      currentInnings: 1,
    },
  })
})

afterAll(cleanup)

describe('ball simulator', () => {
  it('persists deliveries with strictly increasing seq', async () => {
    const events: number[] = []
    const sim = createMatchSimulator({
      prisma,
      matchId: MATCH_ID,
      ballIntervalMs: 50,
      log,
      broadcast: (_m, ball) => events.push(ball.seq),
    })

    const b1 = await sim.tick()
    const b2 = await sim.tick()
    const b3 = await sim.tick()

    expect(b1?.seq).toBe(1)
    expect(b2?.seq).toBe(2)
    expect(b3?.seq).toBe(3)
    expect(events).toEqual([1, 2, 3])
  })

  it('continues seq across simulator restart (new instance, same match)', async () => {
    const simA = createMatchSimulator({ prisma, matchId: MATCH_ID, log, broadcast: () => {} })
    const a = await simA.tick()

    // Simulate process restart: brand-new simulator instance.
    const simB = createMatchSimulator({ prisma, matchId: MATCH_ID, log, broadcast: () => {} })
    const b = await simB.tick()

    expect(b!.seq).toBe(a!.seq + 1)
  })

  it('advances to a new innings after 120 legal balls', { timeout: 60000 }, async () => {
    // Top up innings 1 to exactly 119 legal balls in one bulk insert.
    const legalKinds = [DeliveryKind.NORMAL, DeliveryKind.BYE, DeliveryKind.LEG_BYE]
    const existingLegal = await prisma.ball.count({
      where: { matchId: MATCH_ID, innings: 1, deliveryKind: { in: legalKinds } },
    })
    const maxSeq = (await prisma.ball.aggregate({ where: { matchId: MATCH_ID }, _max: { seq: true } }))._max.seq ?? 0
    const needed = 119 - existingLegal
    expect(needed).toBeGreaterThan(0)

    await prisma.ball.createMany({
      data: Array.from({ length: needed }, (_, j) => {
        const legalIndex = existingLegal + j
        return {
          matchId: MATCH_ID,
          seq: maxSeq + 1 + j,
          innings: 1,
          over: Math.floor(legalIndex / 6),
          ballInOver: (legalIndex % 6) + 1,
          batter: 'Test Batsman',
          bowler: 'Test Bowler',
          runs: 1,
          extras: 0,
          wickets: 0,
          deliveryKind: DeliveryKind.NORMAL,
        }
      }),
    })

    // Deterministic RNG → always a legal NORMAL delivery (1 run, no wicket).
    const sim = createMatchSimulator({
      prisma,
      matchId: MATCH_ID,
      rng: () => 0.5,
      log,
      broadcast: () => {},
    })

    // Next tick: legalBalls=119 <120 → still innings 1 (the 120th legal ball).
    const ball119 = await sim.tick()
    expect(ball119!.innings).toBe(1)
    expect(ball119!.deliveryKind).toBe(DeliveryKind.NORMAL)

    // Now 120 legal balls → next delivery opens innings 2.
    const ball120 = await sim.tick()
    expect(ball120!.innings).toBe(2)
    expect(ball120!.over).toBe(0)
    expect(ball120!.ballInOver).toBe(1)

    const match = await prisma.match.findUniqueOrThrow({ where: { id: MATCH_ID } })
    expect(match.currentInnings).toBe(2)
    expect(match.metadata).toMatchObject({ absoluteInnings: 2, cycle: 1 })
  })

  it('does not broadcast when the database write fails', async () => {
    const broadcasts: unknown[] = []
    const sim = createMatchSimulator({
      prisma,
      matchId: 'match-does-not-exist',
      log,
      broadcast: (_m, ball) => broadcasts.push(ball),
    })
    const result = await sim.tick()
    expect(result).toBeNull()
    expect(broadcasts).toHaveLength(0)
  })

  it('prevents overlapping ticks while one is in flight', async () => {
    const sim = createMatchSimulator({ prisma, matchId: MATCH_ID, log, broadcast: () => {} })
    const [r1, r2] = await Promise.all([sim.tick(), sim.tick()])
    // The in-flight guard lets exactly one tick produce a ball.
    const produced = [r1, r2].filter(Boolean)
    expect(produced).toHaveLength(1)
  })
})

describe('all-out innings handling', () => {
  const ALLOUT_MATCH = `test-sim-allout-${Date.now()}`

  beforeAll(async () => {
    await prisma.match.deleteMany({ where: { id: ALLOUT_MATCH } })
    await prisma.match.create({
      data: {
        id: ALLOUT_MATCH,
        teamOne: 'Allout A',
        teamTwo: 'Allout B',
        status: MatchStatus.LIVE,
        oversPerInnings: 20,
        currentInnings: 1,
      },
    })
    // Nine wickets already fallen in innings 1 (10 legal deliveries).
    await prisma.ball.createMany({
      data: Array.from({ length: 9 }, (_, i) => ({
        matchId: ALLOUT_MATCH,
        seq: i + 1,
        innings: 1,
        over: Math.floor(i / 6),
        ballInOver: (i % 6) + 1,
        batter: 'Batsman',
        bowler: 'Bowler',
        runs: 0,
        extras: 0,
        wickets: 1,
        deliveryKind: DeliveryKind.NORMAL,
      })),
    })
    // Tenth ball without a wicket → 9 wickets, innings still in progress.
    await prisma.ball.create({
      data: {
        matchId: ALLOUT_MATCH,
        seq: 10,
        innings: 1,
        over: 1,
        ballInOver: 4,
        batter: 'Batsman',
        bowler: 'Bowler',
        runs: 1,
        extras: 0,
        wickets: 0,
        deliveryKind: DeliveryKind.NORMAL,
      },
    })
  })

  afterAll(async () => {
    await prisma.match.deleteMany({ where: { id: ALLOUT_MATCH } })
  })

  it('persists and broadcasts the 10th wicket, then opens the next innings', async () => {
    const broadcasts: number[] = []
    // rng = 0.01 → always NORMAL, 0 runs, wicket falls.
    const sim = createMatchSimulator({
      prisma,
      matchId: ALLOUT_MATCH,
      rng: () => 0.01,
      log,
      broadcast: (_m, ball) => broadcasts.push(ball.seq),
    })

    // 10th wicket — must land in innings 1 and be broadcast.
    const tenth = await sim.tick()
    expect(tenth).not.toBeNull()
    expect(tenth!.innings).toBe(1)
    expect(tenth!.wickets).toBe(1)
    expect(tenth!.seq).toBe(11)
    expect(broadcasts).toContain(11)

    // Next delivery must open innings 2 — no more balls for completed innings 1.
    const next = await sim.tick()
    expect(next!.innings).toBe(2)
    expect(next!.over).toBe(0)
    expect(next!.ballInOver).toBe(1)
    expect(next!.seq).toBe(12)

    // Innings 1 ball count is frozen — nothing appended after all-out.
    const inn1Count = await prisma.ball.count({
      where: { matchId: ALLOUT_MATCH, innings: 1 },
    })
    expect(inn1Count).toBe(11)

    // seq stays globally increasing across the innings boundary.
    const seqs = await prisma.ball.findMany({
      where: { matchId: ALLOUT_MATCH },
      orderBy: { seq: 'asc' },
      select: { seq: true },
    })
    expect(seqs.map((s) => s.seq)).toEqual(Array.from({ length: 12 }, (_, i) => i + 1))
  })

  it('does not reopen a completed innings after simulator restart', async () => {
    // Fresh simulator instance (simulated restart) — state comes from DB.
    const sim = createMatchSimulator({
      prisma,
      matchId: ALLOUT_MATCH,
      rng: () => 0.5, // legal NORMAL delivery, no wicket
      log,
      broadcast: () => {},
    })
    const ball = await sim.tick()
    expect(ball!.innings).toBe(2) // still innings 2, never back to 1
    expect(ball!.seq).toBe(13)
  })
})
