// Predictions, settlement & leaderboard tests.
// Pure bucket/points tests need no DB; integration tests use isolated matches.
import express from 'express'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import jwt from 'jsonwebtoken'
import bcrypt from 'bcrypt'
import { prisma } from '../src/config/database.js'
import { env } from '../src/config/env.js'
import { matchesRouter } from '../src/routes/matches.routes.js'
import { errorHandler } from '../src/middleware/errorHandler.js'
import { settleCompletedOvers } from '../src/modules/predictions/settlementService.js'
import { bucketForRuns, pointsForPrediction } from '../src/modules/predictions/buckets.js'
import { DeliveryKind, MatchStatus, PredictionBucket } from '../src/generated/prisma/enums.js'
import { createMatchSimulator } from '../src/simulator/matchSimulator.js'

const RUN = Date.now()
const MATCH_A = `test-pred-a-${RUN}`
const MATCH_B = `test-pred-b-${RUN}`
const MATCH_C = `test-pred-c-${RUN}`
const MATCH_D = `test-pred-d-${RUN}`
const MATCH_E = `test-pred-e-${RUN}`
const ALL_MATCHES = [MATCH_A, MATCH_B, MATCH_C, MATCH_D, MATCH_E]

let server: Server
let base: string
const tokens = new Map<string, string>() // label -> JWT
const userIds = new Map<string, string>()

async function makeUser(label: string, role: 'FAN' | 'ADMIN' = 'FAN') {
  const user = await prisma.user.create({
    data: {
      email: `pred-${label}-${RUN}@test.dev`,
      name: `User ${label}`,
      role,
      hashedPassword: await bcrypt.hash('x', 4),
    },
  })
  userIds.set(label, user.id)
  tokens.set(
    label,
    jwt.sign({ sub: user.id, role }, env.JWT_SECRET, { expiresIn: '1h' }),
  )
  return user
}

function api(path: string, token?: string, init?: RequestInit) {
  return fetch(`${base}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init?.headers,
    },
  })
}

function predict(matchId: string, token: string | undefined, body: object) {
  return api(`/api/matches/${matchId}/predictions`, token, {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

interface BallSpec {
  innings: number
  over: number
  ballInOver: number
  kind?: DeliveryKind
  runs?: number
  extras?: number
  wickets?: number
}

async function addBalls(matchId: string, specs: BallSpec[]) {
  const maxSeq =
    (await prisma.ball.aggregate({ where: { matchId }, _max: { seq: true } }))._max.seq ?? 0
  await prisma.ball.createMany({
    data: specs.map((s, i) => ({
      matchId,
      seq: maxSeq + 1 + i,
      innings: s.innings,
      over: s.over,
      ballInOver: s.ballInOver,
      batter: 'B',
      bowler: 'L',
      runs: s.runs ?? 0,
      extras: s.extras ?? 0,
      wickets: s.wickets ?? 0,
      deliveryKind: s.kind ?? DeliveryKind.NORMAL,
    })),
  })
}

/** Six legal deliveries in one over with the given bat-run list. */
function overBalls(innings: number, over: number, batRuns: number[], extras = 0): BallSpec[] {
  return batRuns.map((r, i) => ({
    innings,
    over,
    ballInOver: i + 1,
    runs: r,
    extras: i === 0 ? extras : 0,
  }))
}

async function makeMatch(id: string) {
  await prisma.match.create({
    data: {
      id,
      teamOne: 'Pred A',
      teamTwo: 'Pred B',
      status: MatchStatus.LIVE,
      oversPerInnings: 20,
      currentInnings: 1,
    },
  })
}

beforeAll(async () => {
  const app = express()
  app.use(express.json())
  app.use('/api/matches', matchesRouter)
  app.use(errorHandler)
  await new Promise<void>((r) => {
    server = app.listen(0, '127.0.0.1', r)
  })
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`

  for (const id of ALL_MATCHES) await makeMatch(id)
  await makeUser('fan1')
  await makeUser('fan2')
  await makeUser('fan3')
  await makeUser('fan4')
  await makeUser('admin', 'ADMIN')
})

afterAll(async () => {
  await prisma.prediction.deleteMany({ where: { matchId: { in: ALL_MATCHES } } })
  await prisma.ball.deleteMany({ where: { matchId: { in: ALL_MATCHES } } })
  await prisma.match.deleteMany({ where: { id: { in: ALL_MATCHES } } })
  await prisma.user.deleteMany({
    where: { email: { startsWith: `pred-` } },
  })
  await new Promise((r) => server.close(r))
})

// ---------------------------------------------------------------------------
// Pure bucket & points tests
// ---------------------------------------------------------------------------

describe('prediction buckets & points (pure)', () => {
  it('maps run totals to buckets at boundaries', () => {
    expect(bucketForRuns(0)).toBe(PredictionBucket.ZERO_TO_FIVE)
    expect(bucketForRuns(5)).toBe(PredictionBucket.ZERO_TO_FIVE)
    expect(bucketForRuns(6)).toBe(PredictionBucket.SIX_TO_TEN)
    expect(bucketForRuns(10)).toBe(PredictionBucket.SIX_TO_TEN)
    expect(bucketForRuns(11)).toBe(PredictionBucket.ELEVEN_PLUS)
    expect(bucketForRuns(20)).toBe(PredictionBucket.ELEVEN_PLUS)
  })

  it('scores exact=10, adjacent=3, otherwise=0', () => {
    expect(pointsForPrediction(PredictionBucket.SIX_TO_TEN, PredictionBucket.SIX_TO_TEN)).toBe(10)
    expect(pointsForPrediction(PredictionBucket.ZERO_TO_FIVE, PredictionBucket.SIX_TO_TEN)).toBe(3)
    expect(pointsForPrediction(PredictionBucket.ELEVEN_PLUS, PredictionBucket.SIX_TO_TEN)).toBe(3)
    expect(pointsForPrediction(PredictionBucket.ZERO_TO_FIVE, PredictionBucket.ELEVEN_PLUS)).toBe(0)
    expect(pointsForPrediction(PredictionBucket.ELEVEN_PLUS, PredictionBucket.ZERO_TO_FIVE)).toBe(0)
  })
})

// ---------------------------------------------------------------------------
// Submission rules
// ---------------------------------------------------------------------------

describe('POST /api/matches/:id/predictions', () => {
  it('rejects unauthenticated requests with 401', async () => {
    const res = await predict(MATCH_A, undefined, {
      innings: 1, over: 5, bucket: 'SIX_TO_TEN',
    })
    expect(res.status).toBe(401)
  })

  it('accepts a valid FAN prediction before the over starts (201 PENDING)', async () => {
    const res = await predict(MATCH_A, tokens.get('fan1'), {
      innings: 1, over: 3, bucket: 'SIX_TO_TEN',
    })
    expect(res.status).toBe(201)
    const body = await res.json()
    expect(body.prediction.status).toBe('PENDING')
    expect(body.prediction.points).toBe(0)
    expect(body.prediction.bucket).toBe('SIX_TO_TEN')
  })

  it('rejects a duplicate prediction for the same user/innings/over with 409', async () => {
    const res = await predict(MATCH_A, tokens.get('fan1'), {
      innings: 1, over: 3, bucket: 'ZERO_TO_FIVE',
    })
    expect(res.status).toBe(409)
    expect((await res.json()).error.code).toBe('DUPLICATE_PREDICTION')
  })

  it('rejects ADMIN users with 403 — predictions are FAN-only', async () => {
    const res = await predict(MATCH_A, tokens.get('admin'), {
      innings: 1, over: 4, bucket: 'ELEVEN_PLUS',
    })
    expect(res.status).toBe(403)
    expect((await res.json()).error.code).toBe('FORBIDDEN')
  })

  it('rejects prediction once the over has started (409 OVER_LOCKED)', async () => {
    await addBalls(MATCH_A, overBalls(1, 0, [1, 0, 4, 0, 0, 0]))
    const res = await predict(MATCH_A, tokens.get('fan2'), {
      innings: 1, over: 0, bucket: 'ZERO_TO_FIVE',
    })
    expect(res.status).toBe(409)
    expect((await res.json()).error.code).toBe('OVER_LOCKED')
  })

  it('rejects invalid over numbers and future innings with 400', async () => {
    const badOver = await predict(MATCH_A, tokens.get('fan2'), {
      innings: 1, over: 20, bucket: 'ZERO_TO_FIVE',
    })
    expect(badOver.status).toBe(400)

    const future = await predict(MATCH_A, tokens.get('fan2'), {
      innings: 5, over: 0, bucket: 'ZERO_TO_FIVE',
    })
    expect(future.status).toBe(400)
    expect((await future.json()).error.code).toBe('INVALID_INNINGS')
  })

  it('rejects unknown match with 404', async () => {
    const res = await predict('no-such-match', tokens.get('fan1'), {
      innings: 1, over: 0, bucket: 'ZERO_TO_FIVE',
    })
    expect(res.status).toBe(404)
  })
})

describe('completed innings rejection', () => {
  it('rejects predictions for a completed innings with 409', async () => {
    // Complete innings 1 of MATCH_B: 120 legal deliveries.
    const specs: BallSpec[] = []
    for (let o = 0; o < 20; o++) {
      specs.push(...overBalls(1, o, [1, 1, 1, 1, 1, 1]))
    }
    await addBalls(MATCH_B, specs)

    const res = await predict(MATCH_B, tokens.get('fan1'), {
      innings: 1, over: 0, bucket: 'ZERO_TO_FIVE',
    })
    expect(res.status).toBe(409)
    expect((await res.json()).error.code).toBe('INNINGS_COMPLETE')

    // And innings 3 is still a "future" innings (current = 2).
    const future = await predict(MATCH_B, tokens.get('fan1'), {
      innings: 3, over: 0, bucket: 'ZERO_TO_FIVE',
    })
    expect(future.status).toBe(400)
  })
})

// ---------------------------------------------------------------------------
// Settlement
// ---------------------------------------------------------------------------

describe('prediction settlement', () => {
  beforeAll(async () => {
    // Three fans predict over 2 of MATCH_C (not yet started).
    await predict(MATCH_C, tokens.get('fan1'), { innings: 1, over: 2, bucket: 'ZERO_TO_FIVE' })
    await predict(MATCH_C, tokens.get('fan2'), { innings: 1, over: 2, bucket: 'SIX_TO_TEN' })
    await predict(MATCH_C, tokens.get('fan3'), { innings: 1, over: 2, bucket: 'ELEVEN_PLUS' })
    // Over 3: fan4 predicts ZERO_TO_FIVE, fan1 predicts ELEVEN_PLUS.
    await predict(MATCH_C, tokens.get('fan4'), { innings: 1, over: 3, bucket: 'ZERO_TO_FIVE' })
    await predict(MATCH_C, tokens.get('fan1'), { innings: 1, over: 3, bucket: 'ELEVEN_PLUS' })
    // Over 4 stays in progress — should NOT settle.
    await predict(MATCH_C, tokens.get('fan2'), { innings: 1, over: 4, bucket: 'SIX_TO_TEN' })
  })

  it('does not settle an over that is still in progress', async () => {
    await addBalls(MATCH_C, overBalls(1, 4, [1, 1, 1])) // only 3 of 6 balls
    await settleCompletedOvers(MATCH_C)
    const p = await prisma.prediction.findFirstOrThrow({
      where: { matchId: MATCH_C, innings: 1, over: 4 },
    })
    expect(p.status).toBe('PENDING')
  })

  it('settles completed overs: exact=10, adjacent=3, non-adjacent=0', async () => {
    // Over 2: 8 total runs → SIX_TO_TEN. Over 3: 12 runs → ELEVEN_PLUS.
    await addBalls(MATCH_C, [
      ...overBalls(1, 2, [4, 1, 1, 1, 1, 0]),
      ...overBalls(1, 3, [4, 4, 2, 1, 1, 0]),
    ])
    const results = await settleCompletedOvers(MATCH_C)
    expect(results.length).toBeGreaterThanOrEqual(2)

    const preds = await prisma.prediction.findMany({
      where: { matchId: MATCH_C, status: 'SETTLED' },
    })
    const byKey = new Map(preds.map((p) => [`${p.userId}:${p.over}`, p.points]))

    expect(byKey.get(`${userIds.get('fan1')}:2`)).toBe(3) // ZERO_TO_FIVE vs SIX_TO_TEN → adjacent
    expect(byKey.get(`${userIds.get('fan2')}:2`)).toBe(10) // exact
    expect(byKey.get(`${userIds.get('fan3')}:2`)).toBe(3) // ELEVEN_PLUS vs SIX_TO_TEN → adjacent
    expect(byKey.get(`${userIds.get('fan4')}:3`)).toBe(0) // ZERO_TO_FIVE vs ELEVEN_PLUS → 0
    expect(byKey.get(`${userIds.get('fan1')}:3`)).toBe(10) // exact ELEVEN_PLUS
  })

  it('is idempotent — running settlement again changes nothing', async () => {
    const before = await prisma.prediction.findMany({
      where: { matchId: MATCH_C, status: 'SETTLED' },
      select: { id: true, points: true },
    })
    await settleCompletedOvers(MATCH_C)
    await settleCompletedOvers(MATCH_C)
    const after = await prisma.prediction.findMany({
      where: { matchId: MATCH_C, status: 'SETTLED' },
      select: { id: true, points: true },
    })
    expect(after).toEqual(before)
  })

  it('concurrent settlement does not award points twice', async () => {
    // fan3 predicts over 5; complete it, then race two settlers.
    await predict(MATCH_C, tokens.get('fan3'), { innings: 1, over: 5, bucket: 'SIX_TO_TEN' })
    await addBalls(MATCH_C, overBalls(1, 5, [2, 2, 2, 2, 2, 0])) // 10 runs → SIX_TO_TEN exact
    await Promise.all([settleCompletedOvers(MATCH_C), settleCompletedOvers(MATCH_C)])
    const p = await prisma.prediction.findFirstOrThrow({
      where: { matchId: MATCH_C, innings: 1, over: 5, userId: userIds.get('fan3') },
    })
    expect(p.status).toBe('SETTLED')
    expect(p.points).toBe(10) // exactly once — not 20
  })

  it('settles a partial final over when the innings ends all-out', async () => {
    // MATCH_D: predict over 1, then bowl 10 balls — over 0 complete (6),
    // over 1 partial (4) with 10 total wickets → innings all out.
    await predict(MATCH_D, tokens.get('fan1'), { innings: 1, over: 1, bucket: 'ZERO_TO_FIVE' })
    const specs: BallSpec[] = [
      ...overBalls(1, 0, [0, 0, 0, 0, 0, 0]).map((b) => ({ ...b, wickets: b.ballInOver <= 5 ? 1 : 0 })),
      // over 1: 4 legal balls, last two are wickets 6..10
      { innings: 1, over: 1, ballInOver: 1, runs: 1, wickets: 1 },
      { innings: 1, over: 1, ballInOver: 2, runs: 1, wickets: 1 },
      { innings: 1, over: 1, ballInOver: 3, runs: 2, wickets: 1 },
      { innings: 1, over: 1, ballInOver: 4, runs: 0, wickets: 2 }, // 10th wicket (double)
    ]
    await addBalls(MATCH_D, specs)
    await settleCompletedOvers(MATCH_D)

    const p = await prisma.prediction.findFirstOrThrow({
      where: { matchId: MATCH_D, innings: 1, over: 1 },
    })
    expect(p.status).toBe('SETTLED')
    // over 1 runs = 1+1+2+0 = 4 → ZERO_TO_FIVE exact → 10 pts
    expect(p.points).toBe(10)
  })
})

// ---------------------------------------------------------------------------
// Leaderboard
// ---------------------------------------------------------------------------

describe('GET /api/matches/:id/leaderboard', () => {
  it('ranks by points desc with documented tie-breaks, no PII', async () => {
    // MATCH_C settled points: fan1 = 3+10=13, fan2 = 10, fan3 = 3+10=13,
    // fan4 = 0, admin = 0 (admin predicted over 4 on MATCH_A — different match).
    const res = await api(`/api/matches/${MATCH_C}/leaderboard`)
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.matchId).toBe(MATCH_C)
    expect(Array.isArray(body.leaderboard)).toBe(true)

    const board = body.leaderboard as Array<Record<string, unknown>>
    expect(board.length).toBeGreaterThanOrEqual(4)

    // Points descending.
    const points = board.map((e) => e.points as number)
    expect([...points].sort((a, b) => b - a)).toEqual(points)

    // fan1 & fan3 tie at 13 → settledPredictions desc: fan1 has 2 settled,
    // fan3 has 2 settled (over2 + over5) → name asc: 'User fan1' < 'User fan3'.
    const fan1 = board.find((e) => e.userId === userIds.get('fan1'))!
    const fan3 = board.find((e) => e.userId === userIds.get('fan3'))!
    expect(fan1.points).toBe(13)
    expect(fan3.points).toBe(13)
    expect(fan1.name <= fan3.name).toBe(true)

    // No private fields leak.
    const raw = JSON.stringify(body)
    expect(raw).not.toContain('hashedPassword')
    expect(raw).not.toContain('@test.dev')
    expect(raw).not.toContain('email')
  })

  it('returns empty leaderboard for match with no settled predictions', async () => {
    const res = await api(`/api/matches/${MATCH_E}/leaderboard`)
    expect(res.status).toBe(200)
    expect((await res.json()).leaderboard).toEqual([])
  })
})

// ---------------------------------------------------------------------------
// Simulator restart recovery
// ---------------------------------------------------------------------------

describe('simulator restart settlement recovery', () => {
  it('settles completed overs left behind while the process was down', async () => {
    // MATCH_E: predict over 0, bowl a complete over — but never settle.
    await predict(MATCH_E, tokens.get('fan2'), { innings: 1, over: 0, bucket: 'SIX_TO_TEN' })
    await addBalls(MATCH_E, overBalls(1, 0, [1, 2, 1, 1, 1, 4])) // 10 runs → SIX_TO_TEN exact

    // Fresh simulator instance = simulated restart. start() triggers the
    // startup settlement pass; use a huge interval so no new balls interfere.
    const sim = createMatchSimulator({
      prisma,
      matchId: MATCH_E,
      ballIntervalMs: 60000,
      log: () => {},
      broadcast: () => {},
    })
    sim.start()
    await new Promise((r) => setTimeout(r, 1500)) // allow async settlement to finish
    sim.stop()

    const p = await prisma.prediction.findFirstOrThrow({
      where: { matchId: MATCH_E, innings: 1, over: 0 },
    })
    expect(p.status).toBe('SETTLED')
    expect(p.points).toBe(10)
  })
})
