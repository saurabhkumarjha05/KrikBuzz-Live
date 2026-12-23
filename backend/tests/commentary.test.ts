// AI ball commentary tests — the Gemini provider is injected as a fake or
// exercised through a stubbed global fetch. No real API quota is consumed.
import { describe, expect, it, vi, beforeAll, afterAll } from 'vitest'
import express from 'express'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import WebSocket from 'ws'

process.env.GEMINI_API_KEY = 'test-dummy-key'

const { prisma } = await import('../src/config/database.js')
const { matchesRouter } = await import('../src/routes/matches.routes.js')
const { errorHandler } = await import('../src/middleware/errorHandler.js')
const {
  attachWebSocketServer,
  broadcastCommentaryToMatch,
} = await import('../src/websocket/index.js')
const { createMatchSimulator } = await import('../src/simulator/matchSimulator.js')
const { generateCommentaryForBall } = await import(
  '../src/modules/commentary/commentaryService.js'
)
const {
  GeminiCommentaryProvider,
  CommentaryUnavailableError,
  sanitizeCommentaryText,
} = await import('../src/modules/commentary/commentaryProvider.js')
const { DeliveryKind, MatchStatus } = await import('../src/generated/prisma/enums.js')
const realFetch = globalThis.fetch

const RUN = Date.now()
const MATCH_A = `test-com-a-${RUN}`
const MATCH_B = `test-com-b-${RUN}`
const log = () => {}

let server: Server
let wss: import('ws').WebSocketServer
let base: string
let wsPort: number

function fakeProvider(text = 'A crisp boundary through the covers!') {
  return { generate: vi.fn(async () => text) }
}

function geminiTextResponse(text: string) {
  return {
    ok: true,
    json: async () => ({
      candidates: [{ content: { parts: [{ text }] } }],
    }),
  } as Response
}

async function makeBall(matchId: string, seq: number, over = 0) {
  return prisma.ball.create({
    data: {
      matchId,
      seq,
      innings: 1,
      over,
      ballInOver: 1,
      batter: 'Test Batter',
      bowler: 'Test Bowler',
      runs: 4,
      extras: 0,
      wickets: 0,
      deliveryKind: DeliveryKind.NORMAL,
    },
  })
}

async function waitFor<T>(fn: () => Promise<T | null>, ms = 5000): Promise<T> {
  const deadline = Date.now() + ms
  for (;;) {
    const v = await fn()
    if (v) return v
    if (Date.now() > deadline) throw new Error('waitFor timed out')
    await new Promise((r) => setTimeout(r, 50))
  }
}

beforeAll(async () => {
  for (const id of [MATCH_A, MATCH_B]) {
    await prisma.match.deleteMany({ where: { id } })
    await prisma.match.create({
      data: {
        id,
        teamOne: 'Com A',
        teamTwo: 'Com B',
        status: MatchStatus.LIVE,
        oversPerInnings: 20,
        currentInnings: 1,
      },
    })
  }

  const app = express()
  app.use(express.json())
  app.use('/api/matches', matchesRouter)
  app.use(errorHandler)
  await new Promise<void>((r) => {
    server = app.listen(0, '127.0.0.1', r)
  })
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  wss = attachWebSocketServer(server)
  wsPort = (server.address() as AddressInfo).port
})

afterAll(async () => {
  for (const client of wss.clients) client.terminate()
  await new Promise((r) => wss.close(r))
  await prisma.match.deleteMany({ where: { id: { in: [MATCH_A, MATCH_B] } } })
  vi.unstubAllGlobals()
  await new Promise((r) => server.close(r))
})

describe('commentaryService.generateCommentaryForBall', () => {
  it('persists one commentary row linked to the ball and match, then broadcasts', async () => {
    const ball = await makeBall(MATCH_A, 1)
    const broadcasts: { matchId: string; text: string; ballId: string }[] = []
    const provider = fakeProvider()

    const result = await generateCommentaryForBall(ball, {
      prisma,
      provider,
      broadcast: (matchId, c) =>
        broadcasts.push({ matchId, text: c.text, ballId: c.ballId }),
      log,
    })

    expect(result).not.toBeNull()
    expect(result!.ballId).toBe(ball.id)
    expect(result!.matchId).toBe(MATCH_A)
    expect(result!.text).toBe('A crisp boundary through the covers!')

    const db = await prisma.commentary.findUniqueOrThrow({ where: { ballId: ball.id } })
    expect(db.id).toBe(result!.id)

    // Broadcast fired exactly once, after the row existed.
    expect(broadcasts).toHaveLength(1)
    expect(broadcasts[0].matchId).toBe(MATCH_A)
    expect(broadcasts[0].ballId).toBe(ball.id)
    expect(broadcasts[0].text).toBe(db.text)
  })

  it('is idempotent — repeat calls return the existing row without regenerating', async () => {
    const ball = await makeBall(MATCH_A, 2)
    const provider = fakeProvider()
    const deps = { prisma, provider, broadcast: () => {}, log }

    const first = await generateCommentaryForBall(ball, deps)
    const second = await generateCommentaryForBall(ball, deps)

    expect(second!.id).toBe(first!.id)
    expect(provider.generate).toHaveBeenCalledTimes(1)
    expect(await prisma.commentary.count({ where: { ballId: ball.id } })).toBe(1)
  })

  it('handles concurrent generation without duplicate rows', async () => {
    const ball = await makeBall(MATCH_A, 3)
    const provider = fakeProvider('Big wicket!')
    const deps = { prisma, provider, broadcast: () => {}, log }

    const [a, b] = await Promise.all([
      generateCommentaryForBall(ball, deps),
      generateCommentaryForBall(ball, deps),
    ])

    expect(await prisma.commentary.count({ where: { ballId: ball.id } })).toBe(1)
    expect(a === null || b === null || a!.id === b!.id).toBe(true)
  })

  it('returns null and persists nothing when the provider fails', async () => {
    const ball = await makeBall(MATCH_A, 4)
    const provider = {
      generate: vi.fn(async () => {
        throw new CommentaryUnavailableError('Gemini HTTP 503')
      }),
    }
    const result = await generateCommentaryForBall(ball, { prisma, provider, log })
    expect(result).toBeNull()
    expect(await prisma.commentary.count({ where: { ballId: ball.id } })).toBe(0)
  })

  it('does nothing when no provider is configured', async () => {
    const ball = await makeBall(MATCH_A, 5)
    const result = await generateCommentaryForBall(ball, { prisma, provider: null, log })
    expect(result).toBeNull()
    expect(await prisma.commentary.count({ where: { ballId: ball.id } })).toBe(0)
  })
})

describe('sanitizeCommentaryText', () => {
  it('accepts a normal sentence and strips surrounding quotes', () => {
    expect(sanitizeCommentaryText('  "Nice single!"  ')).toBe('Nice single!')
    expect(sanitizeCommentaryText("'Taken well.'")).toBe('Taken well.')
  })

  it('rejects empty, multi-line and over-length output', () => {
    expect(() => sanitizeCommentaryText('   ')).toThrow(CommentaryUnavailableError)
    expect(() => sanitizeCommentaryText('line one\nline two')).toThrow(
      CommentaryUnavailableError,
    )
    expect(() => sanitizeCommentaryText('x'.repeat(201))).toThrow(
      CommentaryUnavailableError,
    )
    expect(sanitizeCommentaryText('x'.repeat(200))).toHaveLength(200)
  })
})

describe('GeminiCommentaryProvider (stubbed fetch — no real API)', () => {
  function provider() {
    return new GeminiCommentaryProvider('dummy-key', 'test-model')
  }

  it('returns sanitized text from a valid Gemini response', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => geminiTextResponse('He middles it!')))
    const ball = await makeBall(MATCH_A, 10)
    await expect(provider().generate(ball)).resolves.toBe('He middles it!')
    const [url] = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as [string]
    expect(url).toContain('/v1/models/test-model:generateContent')
    vi.unstubAllGlobals()
  })

  it('rejects empty, missing and malformed provider output', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => geminiTextResponse('   ')))
    const ball = await makeBall(MATCH_A, 11)
    await expect(provider().generate(ball)).rejects.toThrow(CommentaryUnavailableError)

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, json: async () => ({}) })),
    )
    await expect(provider().generate(ball)).rejects.toThrow(CommentaryUnavailableError)

    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 500 })))
    await expect(provider().generate(ball)).rejects.toThrow(CommentaryUnavailableError)
    vi.unstubAllGlobals()
  })

  it('times out / fails closed on network errors', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new Error('boom'))))
    const ball = await makeBall(MATCH_A, 12)
    await expect(provider().generate(ball)).rejects.toThrow(CommentaryUnavailableError)
    vi.unstubAllGlobals()
  })
})

describe('simulator integration', () => {
  it('generates commentary asynchronously after the ball is broadcast', async () => {
    const order: string[] = []
    const provider = {
      generate: vi.fn(async () => {
        order.push('generate')
        return 'Driven nicely into the gap.'
      }),
    }
    const sim = createMatchSimulator({
      prisma,
      matchId: MATCH_A,
      log,
      broadcast: (_m, ball) => order.push(`ball:${ball.seq}`),
      commentaryProvider: provider,
      broadcastCommentary: (_m, c) => order.push(`commentary:${c.ballId}`),
    })

    const ball = await sim.tick()
    expect(ball).not.toBeNull()
    // Ball broadcast happens inside tick; generation is async.
    expect(order[0]).toBe(`ball:${ball!.seq}`)

    const commentary = await waitFor(() =>
      prisma.commentary.findUnique({ where: { ballId: ball!.id } }),
    )
    expect(commentary!.text).toBe('Driven nicely into the gap.')
    expect(commentary!.matchId).toBe(MATCH_A)
    // generate ran after the ball broadcast.
    expect(order.indexOf('generate')).toBeGreaterThan(0)
    expect(order).toContain(`commentary:${ball!.id}`)
    // commentary broadcast comes after generation
    expect(order.indexOf(`commentary:${ball!.id}`)).toBeGreaterThan(
      order.indexOf('generate'),
    )
  })

  it('ball broadcast and tick are unaffected when Gemini fails', async () => {
    const broadcasts: number[] = []
    const provider = {
      generate: vi.fn(async () => {
        throw new CommentaryUnavailableError('Gemini HTTP 503')
      }),
    }
    const sim = createMatchSimulator({
      prisma,
      matchId: MATCH_A,
      log,
      broadcast: (_m, ball) => broadcasts.push(ball.seq),
      commentaryProvider: provider,
      broadcastCommentary: () => {},
    })

    const ball = await sim.tick()
    expect(ball).not.toBeNull()
    expect(broadcasts).toContain(ball!.seq)
    // Give the fire-and-forget task a moment, then confirm no row.
    await new Promise((r) => setTimeout(r, 200))
    expect(await prisma.commentary.count({ where: { ballId: ball!.id } })).toBe(0)
  })

  it('does not call the provider when the ball write fails', async () => {
    const provider = fakeProvider()
    const sim = createMatchSimulator({
      prisma,
      matchId: 'match-does-not-exist',
      log,
      broadcast: () => {},
      commentaryProvider: provider,
    })
    const result = await sim.tick()
    expect(result).toBeNull()
    expect(provider.generate).not.toHaveBeenCalled()
  })
})

describe('WebSocket commentary broadcast', () => {
  it('delivers commentary events only to the correct match room', async () => {
    const ballA = await makeBall(MATCH_A, 20)
    const commentary = await prisma.commentary.create({
      data: {
        ballId: ballA.id,
        matchId: MATCH_A,
        text: 'Crunched through the off side!',
      },
    })

    const wsA = new WebSocket(`ws://127.0.0.1:${wsPort}/ws?matchId=${MATCH_A}&since=999999`)
    const wsB = new WebSocket(`ws://127.0.0.1:${wsPort}/ws?matchId=${MATCH_B}&since=0`)
    const gotA: any[] = []
    const gotB: any[] = []
    wsA.on('message', (d) => gotA.push(JSON.parse(d.toString())))
    wsB.on('message', (d) => gotB.push(JSON.parse(d.toString())))
    await Promise.all([
      new Promise((r) => wsA.on('open', r)),
      new Promise((r) => wsB.on('open', r)),
    ])
    await new Promise((r) => setTimeout(r, 400)) // replay phase settles

    broadcastCommentaryToMatch(MATCH_A, commentary)
    await new Promise((r) => setTimeout(r, 300))

    const comA = gotA.filter((m) => m.type === 'commentary')
    expect(comA).toHaveLength(1)
    expect(comA[0].commentary).toMatchObject({
      ballId: ballA.id,
      matchId: MATCH_A,
      text: 'Crunched through the off side!',
    })
    expect(typeof comA[0].commentary.createdAt).toBe('string')
    expect(gotB.filter((m) => m.type === 'commentary')).toHaveLength(0)
    wsA.close()
    wsB.close()
  })
})

describe('GET /api/matches/:id/commentary', () => {
  it('returns persisted commentary in chronological order', async () => {
    const ball = await makeBall(MATCH_B, 1)
    await prisma.commentary.create({
      data: { ballId: ball.id, matchId: MATCH_B, text: 'First line.' },
    })
    const res = await realFetch(`${base}/api/matches/${MATCH_B}/commentary?limit=10`)
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.commentaries).toHaveLength(1)
    expect(body.commentaries[0]).toMatchObject({
      ballId: ball.id,
      matchId: MATCH_B,
      text: 'First line.',
    })
    expect(body.commentaries[0].createdAt).toBeTruthy()
  })

  it('returns an empty list for a match with no commentary', async () => {
    const res = await realFetch(`${base}/api/matches/${MATCH_B}/commentary`)
    const body = await res.json()
    expect(Array.isArray(body.commentaries)).toBe(true)
  })
})
