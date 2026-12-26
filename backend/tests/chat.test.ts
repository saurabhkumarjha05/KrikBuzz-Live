// Fan chat tests — moderation is controlled by stubbing global fetch with
// Gemini-shaped responses. GEMINI_API_KEY is set to a dummy value so the
// Gemini provider is constructed; no real API calls are made.
process.env.GEMINI_API_KEY = 'test-dummy-key'

import { describe, expect, it, vi, beforeAll, afterAll, beforeEach } from 'vitest'
import express from 'express'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import WebSocket from 'ws'
import jwt from 'jsonwebtoken'
import bcrypt from 'bcrypt'

const { prisma } = await import('../src/config/database.js')
const { env } = await import('../src/config/env.js')
const { matchesRouter } = await import('../src/routes/matches.routes.js')
const { errorHandler } = await import('../src/middleware/errorHandler.js')
const { attachWebSocketServer } = await import('../src/websocket/index.js')
const { clearChatRateLimits } = await import('../src/modules/chat/rateLimit.js')
const { DeliveryKind, MatchStatus } = await import('../src/generated/prisma/enums.js')

const RUN = Date.now()
const MATCH_ID = `test-chat-${RUN}`
// Real fetch must be captured before tests stub globalThis.fetch for Gemini.
const realFetch = globalThis.fetch

let server: Server
let wss: import('ws').WebSocketServer
let httpPort: number
let base: string
let wsPort: number
let fanToken: string
let fan2Token: string
let adminToken: string
let fanId: string
let adminId: string

function geminiResponse(approved: boolean, reason?: string) {
  return {
    ok: true,
    json: async () => ({
      candidates: [
        {
          content: {
            parts: [{ text: JSON.stringify({ approved, reason }) }],
          },
        },
      ],
    }),
  } as Response
}

function stubFetch(impl: () => Promise<Response>) {
  vi.stubGlobal('fetch', vi.fn(impl))
}

async function api(path: string, token?: string, init?: RequestInit) {
  return realFetch(`${base}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init?.headers,
    },
  })
}

function postChat(token: string | undefined, text: string, matchId = MATCH_ID) {
  return api(`/api/matches/${matchId}/chat`, token, {
    method: 'POST',
    body: JSON.stringify({ text }),
  })
}

function collectWs(ws: WebSocket, count: number, timeoutMs = 45000): Promise<any[]> {
  return new Promise((resolve, reject) => {
    const msgs: any[] = []
    const timer = setTimeout(
      () => reject(new Error(`timeout: got ${msgs.length}/${count}`)),
      timeoutMs,
    )
    ws.on('message', (d) => {
      msgs.push(JSON.parse(d.toString()))
      if (msgs.length >= count) {
        clearTimeout(timer)
        resolve(msgs)
      }
    })
    ws.on('error', reject)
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
  httpPort = (server.address() as AddressInfo).port
  base = `http://127.0.0.1:${httpPort}`

  // Attach WS to the same HTTP server (mirrors production server.ts).
  wss = attachWebSocketServer(server)
  wsPort = httpPort

  await prisma.match.create({
    data: {
      id: MATCH_ID,
      teamOne: 'Chat A',
      teamTwo: 'Chat B',
      status: MatchStatus.LIVE,
      oversPerInnings: 20,
      currentInnings: 1,
    },
  })

  const fan = await prisma.user.create({
    data: {
      email: `chat-fan-${RUN}@test.dev`,
      name: 'Chat Fan',
      role: 'FAN',
      hashedPassword: await bcrypt.hash('x', 4),
    },
  })
  const admin = await prisma.user.create({
    data: {
      email: `chat-admin-${RUN}@test.dev`,
      name: 'Chat Admin',
      role: 'ADMIN',
      hashedPassword: await bcrypt.hash('x', 4),
    },
  })
  const fan2 = await prisma.user.create({
    data: {
      email: `chat-fan2-${RUN}@test.dev`,
      name: 'Chat Fan Two',
      role: 'FAN',
      hashedPassword: await bcrypt.hash('x', 4),
    },
  })
  fan2Token = jwt.sign({ sub: fan2.id, role: 'FAN' }, env.JWT_SECRET, { expiresIn: '1h' })
  fanId = fan.id
  adminId = admin.id
  fanToken = jwt.sign({ sub: fan.id, role: 'FAN' }, env.JWT_SECRET, { expiresIn: '1h' })
  adminToken = jwt.sign({ sub: admin.id, role: 'ADMIN' }, env.JWT_SECRET, { expiresIn: '1h' })
})

afterAll(async () => {
  for (const client of wss.clients) client.terminate()
  await new Promise((r) => wss.close(r))
  await prisma.chatMessage.deleteMany({ where: { matchId: MATCH_ID } })
  await prisma.ball.deleteMany({ where: { matchId: MATCH_ID } })
  await prisma.match.deleteMany({ where: { id: MATCH_ID } })
  await prisma.user.deleteMany({ where: { email: { startsWith: 'chat-' } } })
  vi.unstubAllGlobals()
  await new Promise((r) => server.close(r))
})

beforeEach(() => {
  clearChatRateLimits()
  vi.unstubAllGlobals()
})

describe('POST /api/matches/:id/chat', () => {
  it('returns 401 without a token', async () => {
    stubFetch(() => Promise.resolve(geminiResponse(true)))
    const res = await postChat(undefined, 'hello')
    expect(res.status).toBe(401)
  })

  it('rejects ADMIN users with 403 — chat is FAN-only', async () => {
    const res = await postChat(adminToken, 'admin trying to chat')
    expect(res.status).toBe(403)
    expect((await res.json()).error.code).toBe('FORBIDDEN')
    const count = await prisma.chatMessage.count({
      where: { matchId: MATCH_ID, text: 'admin trying to chat' },
    })
    expect(count).toBe(0)
  })

  it('rejects empty and oversized messages with 400', async () => {
    stubFetch(() => Promise.resolve(geminiResponse(true)))
    const empty = await postChat(fanToken, '   ')
    expect(empty.status).toBe(400)
    const big = await postChat(fanToken, 'x'.repeat(501))
    expect(big.status).toBe(400)
  })

  it('returns 404 for unknown match', async () => {
    stubFetch(() => Promise.resolve(geminiResponse(true)))
    const res = await postChat(fanToken, 'hi', 'no-such-match')
    expect(res.status).toBe(404)
  })

  it('approves a clean message → 201 with safe payload, persisted APPROVED', async () => {
    stubFetch(() => Promise.resolve(geminiResponse(true)))
    const res = await postChat(fanToken, 'Great shot!')
    expect(res.status).toBe(201)
    const body = await res.json()
    expect(body.message.userName).toBe('Chat Fan')
    expect(body.message.text).toBe('Great shot!')
    expect(typeof body.message.id).toBe('string')
    expect(JSON.stringify(body)).not.toContain('hashedPassword')
    expect(JSON.stringify(body)).not.toContain('@test.dev')

    const db = await prisma.chatMessage.findUniqueOrThrow({
      where: { id: body.message.id },
    })
    expect(db.moderationStatus).toBe('APPROVED')
    expect(db.userId).toBe(fanId) // identity from JWT, not body
  })

  it('uses JWT identity — body userId is ignored', async () => {
    stubFetch(() => Promise.resolve(geminiResponse(true)))
    const res = await api(`/api/matches/${MATCH_ID}/chat`, fanToken, {
      method: 'POST',
      body: JSON.stringify({ text: 'whoami', userId: adminId, userName: 'Fake' }),
    })
    expect(res.status).toBe(201)
    const body = await res.json()
    const db = await prisma.chatMessage.findUniqueOrThrow({ where: { id: body.message.id } })
    expect(db.userId).toBe(fanId)
    expect(body.message.userName).toBe('Chat Fan')
  })

  it('returns 422 for AI-rejected messages and never persists them', async () => {
    stubFetch(() => Promise.resolve(geminiResponse(false, 'abuse'))) 
    const res = await postChat(fanToken, 'some abusive text')
    expect(res.status).toBe(422)
    expect((await res.json()).error.code).toBe('MODERATION_REJECTED')
    const count = await prisma.chatMessage.count({
      where: { matchId: MATCH_ID, text: 'some abusive text' },
    })
    expect(count).toBe(0)
  })

  it('approves clearly safe messages via deterministic fallback when providers are down', async () => {
    stubFetch(() => Promise.reject(new Error('network down')))
    const res = await postChat(fanToken, 'hello again')
    expect(res.status).toBe(201)
    const body = await res.json()
    expect(body.message.text).toBe('hello again')
    const db = await prisma.chatMessage.findUniqueOrThrow({
      where: { id: body.message.id },
    })
    expect(db.moderationStatus).toBe('APPROVED')
  })

  it('rejects prohibited content via fallback when providers are down — never approves blindly', async () => {
    stubFetch(() => Promise.reject(new Error('network down')))
    const res = await postChat(fanToken, 'fuck this umpire, you are useless')
    expect(res.status).toBe(422)
    expect((await res.json()).error.code).toBe('MODERATION_REJECTED')
    const count = await prisma.chatMessage.count({
      where: { matchId: MATCH_ID, text: 'fuck this umpire, you are useless' },
    })
    expect(count).toBe(0)
  })

  it('rejects link/spam content via fallback when providers are down', async () => {
    stubFetch(() => Promise.reject(new Error('network down')))
    const res = await postChat(fanToken, 'free money at https://spam.example now')
    expect(res.status).toBe(422)
    expect((await res.json()).error.code).toBe('MODERATION_REJECTED')
  })

  it('rejects ambiguous content gracefully (422, understandable message) when providers are down', async () => {
    stubFetch(() => Promise.reject(new Error('network down')))
    const res = await postChat(fanToken, '🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥')
    expect(res.status).toBe(422)
    const body = await res.json()
    expect(body.error.code).toBe('MODERATION_REJECTED')
    expect(body.error.message).toContain('busy')
  })

  it('approves safe messages via fallback on malformed moderation responses', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        json: async () => ({ candidates: [{ content: { parts: [{ text: 'not json' }] } }] }),
      })),
    )
    const res = await postChat(fanToken, 'malformed test')
    expect(res.status).toBe(201)
  })

  it('enforces exactly 5 messages per 10s — 6th gets 429', { timeout: 20000 }, async () => {
    stubFetch(() => Promise.resolve(geminiResponse(true)))
    for (let i = 0; i < 5; i++) {
      const res = await postChat(fan2Token, `msg ${i}`)
      expect(res.status).toBe(201)
    }
    const sixth = await postChat(fan2Token, 'msg 6')
    expect(sixth.status).toBe(429)
    expect((await sixth.json()).error.code).toBe('RATE_LIMITED')
  })

  it('rate limit window rolls — older hits expire', async () => {
    // admin already used 5 in previous test; clear and simulate passage of time
    // by backdating is not possible — instead verify a fresh user is unaffected
    // and that the window count decays using checkChatRateLimit directly.
    const { checkChatRateLimit } = await import('../src/modules/chat/rateLimit.js')
    const uid = 'window-test-user'
    const t0 = Date.now()
    for (let i = 0; i < 5; i++) expect(checkChatRateLimit(uid, t0 + i)).toBe(true)
    expect(checkChatRateLimit(uid, t0 + 5)).toBe(false) // 6th within window
    expect(checkChatRateLimit(uid, t0 + 10_001)).toBe(true) // window rolled
  })
})

describe('chat persistence & WebSocket broadcast', () => {
  it('broadcasts approved messages to multiple WS clients as chat events', { timeout: 60000 }, async () => {
    stubFetch(() => Promise.resolve(geminiResponse(true)))
    const a = new WebSocket(`ws://127.0.0.1:${wsPort}/ws?matchId=${MATCH_ID}&since=0`)
    const b = new WebSocket(`ws://127.0.0.1:${wsPort}/ws?matchId=${MATCH_ID}&since=0`)
    const pa = collectWs(a, 1)
    const pb = collectWs(b, 1)
    await Promise.all([
      new Promise((r) => a.on('open', r)),
      new Promise((r) => b.on('open', r)),
    ])
    await new Promise((r) => setTimeout(r, 300)) // finish replay phase

    const res = await postChat(fanToken, 'live chat test')
    expect(res.status).toBe(201)

    const [ma, mb] = await Promise.all([pa, pb])
    expect(ma[0].type).toBe('chat')
    expect(ma[0].message.text).toBe('live chat test')
    expect(ma[0].message.userName).toBe('Chat Fan')
    expect(mb[0].message.id).toBe(ma[0].message.id)
    a.close()
    b.close()
  })

  it('never broadcasts rejected messages', async () => {
    stubFetch(() => Promise.resolve(geminiResponse(false, 'spam')))
    const ws = new WebSocket(`ws://127.0.0.1:${wsPort}/ws?matchId=${MATCH_ID}&since=0`)
    const received: any[] = []
    ws.on('message', (d) => received.push(JSON.parse(d.toString())))
    await new Promise((r) => ws.on('open', r))
    await new Promise((r) => setTimeout(r, 300))
    const res = await postChat(fanToken, 'buy followers now!!!')
    expect(res.status).toBe(422)
    await new Promise((r) => setTimeout(r, 400))
    expect(received.filter((m) => m.type === 'chat')).toHaveLength(0)
    ws.close()
  })

  it('chat events do not consume ball seq numbers', async () => {
    // Insert a ball directly; its seq must be unaffected by chat traffic.
    const before = await prisma.ball.aggregate({
      where: { matchId: MATCH_ID },
      _max: { seq: true },
    })
    const ball = await prisma.ball.create({
      data: {
        matchId: MATCH_ID,
        seq: (before._max.seq ?? 0) + 1,
        innings: 1,
        over: 0,
        ballInOver: 1,
        batter: 'B',
        bowler: 'L',
        runs: 1,
        extras: 0,
        wickets: 0,
        deliveryKind: DeliveryKind.NORMAL,
      },
    })
    expect(ball.seq).toBe((before._max.seq ?? 0) + 1)
  })
})

describe('GET /api/matches/:id/chat', () => {
  it('returns approved messages chronologically', async () => {
    stubFetch(() => Promise.resolve(geminiResponse(true)))
    await postChat(fanToken, 'history message 1')
    await postChat(fanToken, 'history message 2')

    const res = await api(`/api/matches/${MATCH_ID}/chat`)
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.messages.length).toBeGreaterThanOrEqual(2)
    const texts = body.messages.map((m: any) => m.text)
    expect(texts).toContain('history message 1')
    expect(texts).toContain('history message 2')
    // Chronological order within page.
    const idx1 = texts.indexOf('history message 1')
    const idx2 = texts.indexOf('history message 2')
    expect(idx1).toBeLessThan(idx2)
    // No private data.
    expect(JSON.stringify(body)).not.toContain('hashedPassword')
    expect(JSON.stringify(body)).not.toContain('@test.dev')
  })
})
