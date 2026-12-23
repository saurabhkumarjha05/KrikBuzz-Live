// GET /api/matches — match-list endpoint tests.
// HTTP tests run against the real Neon database (same convention as the
// other integration suites); service-level tests use a stubbed client for
// the empty-database case, which cannot be exercised safely on shared data.
import express from 'express'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { prisma } from '../src/config/database.js'
import { matchesRouter } from '../src/routes/matches.routes.js'
import { errorHandler } from '../src/middleware/errorHandler.js'
import { listMatchScores } from '../src/modules/scoring/scoreService.js'
import { DeliveryKind, MatchStatus } from '../src/generated/prisma/enums.js'
import type { PrismaClient } from '../src/generated/prisma/client.js'

const RUN = Date.now()
const MATCH_LIVE = `test-list-live-${RUN}`
const MATCH_DONE = `test-list-done-${RUN}`
const ALL_MATCHES = [MATCH_LIVE, MATCH_DONE]

let server: Server
let base: string

beforeAll(async () => {
  const app = express()
  app.use(express.json())
  app.use('/api/matches', matchesRouter)
  app.use(errorHandler)

  await new Promise<void>((r) => {
    server = app.listen(0, '127.0.0.1', r)
  })
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`

  await prisma.match.createMany({
    data: [
      {
        id: MATCH_LIVE,
        teamOne: 'List A',
        teamTwo: 'List B',
        venue: 'List Stadium',
        status: MatchStatus.LIVE,
        oversPerInnings: 20,
        currentInnings: 1,
      },
      {
        id: MATCH_DONE,
        teamOne: 'List C',
        teamTwo: 'List D',
        status: MatchStatus.COMPLETED,
        oversPerInnings: 50,
        currentInnings: 2,
      },
    ],
  })

  // Two legal deliveries for the live match → current score 7/0, 1.1 ov.
  await prisma.ball.createMany({
    data: [
      {
        matchId: MATCH_LIVE,
        seq: 1,
        innings: 1,
        over: 0,
        ballInOver: 1,
        batter: 'B1',
        bowler: 'L1',
        runs: 4,
      },
      {
        matchId: MATCH_LIVE,
        seq: 2,
        innings: 1,
        over: 0,
        ballInOver: 2,
        batter: 'B1',
        bowler: 'L1',
        runs: 1,
        extras: 2,
        deliveryKind: DeliveryKind.NO_BALL,
      },
      {
        matchId: MATCH_LIVE,
        seq: 3,
        innings: 1,
        over: 0,
        ballInOver: 3,
        batter: 'B2',
        bowler: 'L1',
        runs: 6,
        wickets: 1,
      },
    ],
  })
})

afterAll(async () => {
  await prisma.ball.deleteMany({ where: { matchId: { in: ALL_MATCHES } } })
  await prisma.match.deleteMany({ where: { id: { in: ALL_MATCHES } } })
  await new Promise((r) => server.close(r))
})

describe('GET /api/matches', () => {
  it('returns 200 with a matches array', async () => {
    const res = await fetch(`${base}/api/matches`)
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(Array.isArray(body.matches)).toBe(true)
  })

  it('includes every persisted match — including the seeded demo match', async () => {
    const res = await fetch(`${base}/api/matches`)
    const body = await res.json()
    const ids = body.matches.map((m: { match: { id: string } }) => m.match.id)

    const dbIds = (await prisma.match.findMany({ select: { id: true } })).map((m) => m.id)
    for (const id of dbIds) expect(ids).toContain(id)
    // The permanent demo match is seeded in the shared Neon database.
    expect(ids).toContain('demo')
  })

  it('returns the documented response structure for each match', async () => {
    const res = await fetch(`${base}/api/matches`)
    const body = await res.json()
    const item = body.matches.find(
      (m: { match: { id: string } }) => m.match.id === MATCH_LIVE,
    )
    expect(item).toBeDefined()

    expect(item.match).toMatchObject({
      id: MATCH_LIVE,
      teamOne: 'List A',
      teamTwo: 'List B',
      venue: 'List Stadium',
      status: 'LIVE',
      oversPerInnings: 20,
      currentInnings: 1,
    })
    expect(item.match.createdAt).toBeDefined()
    expect(item.score.currentInnings).toBe(1)
    expect(item.score.current).toMatchObject({
      innings: 1,
      battingTeam: 'teamOne',
      wickets: 1,
      legalBalls: 2, // no-ball is illegal; NORMAL deliveries = seq 1 and 3
      oversDisplay: '0.2',
    })
  })

  it('derives the current score from persisted balls only', async () => {
    const res = await fetch(`${base}/api/matches`)
    const body = await res.json()
    const item = body.matches.find(
      (m: { match: { id: string } }) => m.match.id === MATCH_LIVE,
    )
    // runs: seq1=4, seq2=1 bat + 2 extras (NO_BALL), seq3=6 → total 13
    expect(item.score.current.runs).toBe(13)
    expect(item.score.current.runRate).toBeCloseTo((13 * 6) / 2)
  })

  it('returns a zeroed current innings for matches with no balls', async () => {
    const res = await fetch(`${base}/api/matches`)
    const body = await res.json()
    const item = body.matches.find(
      (m: { match: { id: string } }) => m.match.id === MATCH_DONE,
    )
    // deriveMatchScore always materializes the next innings — same contract
    // as GET /:id/summary — so an empty match shows a 0/0 "0.0" ov snapshot.
    expect(item.score.current).toMatchObject({
      innings: 1,
      runs: 0,
      wickets: 0,
      legalBalls: 0,
      oversDisplay: '0.0',
    })
    expect(item.score.currentInnings).toBe(1)
  })

  it('orders LIVE matches before COMPLETED ones', async () => {
    const res = await fetch(`${base}/api/matches`)
    const body = await res.json()
    const liveIdx = body.matches.findIndex(
      (m: { match: { id: string } }) => m.match.id === MATCH_LIVE,
    )
    const doneIdx = body.matches.findIndex(
      (m: { match: { id: string } }) => m.match.id === MATCH_DONE,
    )
    expect(liveIdx).toBeGreaterThanOrEqual(0)
    expect(doneIdx).toBeGreaterThan(liveIdx)
  })
})

describe('listMatchScores (service)', () => {
  it('returns an empty array for an empty database', async () => {
    const stub = {
      match: { findMany: async () => [] },
      ball: { findMany: async () => [] },
    } as unknown as PrismaClient
    await expect(listMatchScores(stub)).resolves.toEqual([])
  })

  it('does not query balls when there are no matches', async () => {
    let ballQueries = 0
    const stub = {
      match: { findMany: async () => [] },
      ball: {
        findMany: async () => {
          ballQueries += 1
          return []
        },
      },
    } as unknown as PrismaClient
    await listMatchScores(stub)
    expect(ballQueries).toBe(0)
  })
})
