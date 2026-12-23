// WebSocket integration tests — real HTTP server + real Neon database.
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import WebSocket from 'ws'
import { prisma } from '../src/config/database.js'
import { DeliveryKind, MatchStatus } from '../src/generated/prisma/enums.js'
import { attachWebSocketServer, broadcastToMatch } from '../src/websocket/index.js'
import { createBallWithNextSeq } from '../src/repositories/ball.repository.js'

const MATCH_ID = `test-ws-${Date.now()}`

let server: Server
let port: number

function wsUrl(matchId: string, since = 0): string {
  return `ws://127.0.0.1:${port}/ws?matchId=${matchId}&since=${since}`
}

function collect(ws: WebSocket, count: number, timeoutMs = 8000): Promise<any[]> {
  return new Promise((resolve, reject) => {
    const msgs: any[] = []
    const timer = setTimeout(
      () => reject(new Error(`timeout waiting for ${count} messages, got ${msgs.length}`)),
      timeoutMs,
    )
    ws.on('message', (data) => {
      msgs.push(JSON.parse(data.toString()))
      if (msgs.length >= count) {
        clearTimeout(timer)
        resolve(msgs)
      }
    })
    ws.on('error', reject)
  })
}

function nextMessage(ws: WebSocket, timeoutMs = 8000): Promise<any> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('message timeout')), timeoutMs)
    ws.once('message', (data) => {
      clearTimeout(timer)
      resolve(JSON.parse(data.toString()))
    })
    ws.once('error', reject)
  })
}

beforeAll(async () => {
  await prisma.match.deleteMany({ where: { id: MATCH_ID } })
  await prisma.match.create({
    data: {
      id: MATCH_ID,
      teamOne: 'WS A',
      teamTwo: 'WS B',
      status: MatchStatus.LIVE,
      oversPerInnings: 20,
      currentInnings: 1,
    },
  })
  // Two persisted balls for replay.
  for (let i = 0; i < 2; i++) {
    await createBallWithNextSeq(MATCH_ID, {
      innings: 1,
      over: 0,
      ballInOver: i + 1,
      batter: 'Batsman',
      bowler: 'Bowler',
      runs: i,
      extras: 0,
      wickets: 0,
      deliveryKind: DeliveryKind.NORMAL,
    })
  }

  server = createServer()
  attachWebSocketServer(server)
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  port = (server.address() as AddressInfo).port
})

afterAll(async () => {
  await prisma.match.deleteMany({ where: { id: MATCH_ID } })
  await prisma.match.deleteMany({ where: { id: `${MATCH_ID}-race` } })
  await new Promise((r) => server.close(r))
})

describe('websocket /ws', () => {
  it('rejects invalid parameters', async () => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`)
    const msg = await nextMessage(ws)
    expect(msg.type).toBe('error')
    ws.close()
  })

  it('rejects unknown matchId', async () => {
    const ws = new WebSocket(wsUrl('no-such-match'))
    const msg = await nextMessage(ws)
    expect(msg.type).toBe('error')
    ws.close()
  })

  it('replays persisted balls then delivers live balls in order', async () => {
    const ws = new WebSocket(wsUrl(MATCH_ID, 0))
    const msgsPromise = collect(ws, 4)
    await new Promise((r) => ws.on('open', r))
    // Let the 2-ball replay finish, then persist + broadcast 2 live balls.
    await new Promise((r) => setTimeout(r, 400))
    for (let i = 0; i < 2; i++) {
      const ball = await createBallWithNextSeq(MATCH_ID, {
        innings: 1,
        over: 0,
        ballInOver: 3 + i,
        batter: 'B',
        bowler: 'L',
        runs: 1,
        extras: 0,
        wickets: 0,
        deliveryKind: DeliveryKind.NORMAL,
      })
      broadcastToMatch(MATCH_ID, ball)
    }
    const msgs = await msgsPromise
    const seqs = msgs.map((m) => m.seq)
    expect(seqs).toEqual([1, 2, 3, 4])
    expect(msgs.every((m) => m.type === 'ball' && m.matchId === MATCH_ID)).toBe(true)
    ws.close()
  })

  it('delivers balls to multiple connected clients', async () => {
    const a = new WebSocket(wsUrl(MATCH_ID, 4))
    const b = new WebSocket(wsUrl(MATCH_ID, 4))
    const maPromise = nextMessage(a)
    const mbPromise = nextMessage(b)
    await Promise.all([
      new Promise((r) => a.on('open', r)),
      new Promise((r) => b.on('open', r)),
    ])
    // Wait until both finished replay (no messages expected since since=4 > max seq 4).
    await new Promise((r) => setTimeout(r, 300))

    const ball = await createBallWithNextSeq(MATCH_ID, {
      innings: 1,
      over: 1,
      ballInOver: 1,
      batter: 'B',
      bowler: 'L',
      runs: 4,
      extras: 0,
      wickets: 0,
      deliveryKind: DeliveryKind.NORMAL,
    })
    broadcastToMatch(MATCH_ID, ball)

    const [ma, mb] = await Promise.all([maPromise, mbPromise])
    expect(ma.seq).toBe(ball.seq)
    expect(mb.seq).toBe(ball.seq)
    a.close()
    b.close()
  })

  it('replay→live has no gap and no duplicates under concurrent inserts', { timeout: 90000 }, async () => {
    // Fresh match with a backlog so replay takes measurable time.
    const MID = `${MATCH_ID}-race`
    await prisma.match.create({
      data: {
        id: MID,
        teamOne: 'R A',
        teamTwo: 'R B',
        status: MatchStatus.LIVE,
        oversPerInnings: 20,
        currentInnings: 1,
      },
    })
    for (let i = 0; i < 30; i++) {
      await createBallWithNextSeq(MID, {
        innings: 1,
        over: Math.floor(i / 6),
        ballInOver: (i % 6) + 1,
        batter: 'B',
        bowler: 'L',
        runs: 1,
        extras: 0,
        wickets: 0,
        deliveryKind: DeliveryKind.NORMAL,
      })
    }

    const ws = new WebSocket(wsUrl(MID, 0))
    const msgsPromise = collect(ws, 35, 15000)
    // While replay is in flight, persist + broadcast 5 more balls.
    for (let i = 0; i < 5; i++) {
      const ball = await createBallWithNextSeq(MID, {
        innings: 1,
        over: 5,
        ballInOver: i + 1,
        batter: 'B',
        bowler: 'L',
        runs: 2,
        extras: 0,
        wickets: 0,
        deliveryKind: DeliveryKind.NORMAL,
      })
      broadcastToMatch(MID, ball)
    }

    const msgs = await msgsPromise
    const seqs = msgs.map((m) => m.seq)
    expect(new Set(seqs).size).toBe(35) // no duplicates
    expect([...seqs].sort((a, b) => a - b)).toEqual(Array.from({ length: 35 }, (_, i) => i + 1))
    ws.close()
  })
})
