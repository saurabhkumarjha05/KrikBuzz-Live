// WebSocket server for live ball events.
//
// Endpoint: /ws?matchId=<id>&since=<seq>
//
// Synchronization strategy (no replay→live gap):
//   1. Client is registered in the match room with replaying=true BEFORE the
//      replay query runs, so no live event can be missed.
//   2. Persisted balls with seq > since are sent ascending (bounded take).
//   3. Live events arriving during replay are buffered per client.
//   4. After replay, buffered events with seq > last replayed seq are flushed
//      in seq order — duplicates are filtered, ordering is preserved.

import type { Server } from 'node:http'
import { WebSocketServer, type WebSocket } from 'ws'
import { prisma } from '../config/database.js'
import { getBallsSince } from '../repositories/ball.repository.js'
import type { Ball } from '../generated/prisma/client.js'
import { notifyWicket } from '../modules/push/pushService.js'

export interface BallEventPayload {
  type: 'ball'
  seq: number
  id: string
  matchId: string
  innings: number
  over: number
  ballInOver: number
  batter: string
  bowler: string
  runs: number
  extras: number
  totalRuns: number
  wickets: number
  deliveryKind: string
  bowledAt: string
}

export function toBallEvent(ball: Ball): BallEventPayload {
  return {
    type: 'ball',
    seq: ball.seq,
    id: ball.id,
    matchId: ball.matchId,
    innings: ball.innings,
    over: ball.over,
    ballInOver: ball.ballInOver,
    batter: ball.batter,
    bowler: ball.bowler,
    runs: ball.runs,
    extras: ball.extras,
    totalRuns: ball.runs + ball.extras,
    wickets: ball.wickets,
    deliveryKind: ball.deliveryKind,
    bowledAt: ball.bowledAt.toISOString(),
  }
}

interface ClientState {
  ws: WebSocket
  matchId: string
  replaying: boolean
  buffer: Ball[]
  lastSentSeq: number
}

const rooms = new Map<string, Set<ClientState>>()
const REPLAY_LIMIT = 1000

function room(matchId: string): Set<ClientState> {
  let set = rooms.get(matchId)
  if (!set) {
    set = new Set()
    rooms.set(matchId, set)
  }
  return set
}

function safeSend(ws: WebSocket, payload: unknown): boolean {
  if (ws.readyState !== ws.OPEN) return false
  try {
    ws.send(JSON.stringify(payload))
    return true
  } catch {
    return false
  }
}

function dropClient(state: ClientState): void {
  const set = rooms.get(state.matchId)
  set?.delete(state)
  if (set && set.size === 0) rooms.delete(state.matchId)
  try {
    state.ws.close()
  } catch {
    /* already closed */
  }
}

async function handleConnection(ws: WebSocket, requestUrl: string): Promise<void> {
  const url = new URL(requestUrl, 'http://localhost')
  const matchId = url.searchParams.get('matchId')
  const sinceParam = url.searchParams.get('since')
  const since = sinceParam === null ? 0 : Number.parseInt(sinceParam, 10)

  if (!matchId || !Number.isInteger(since) || since < 0) {
    safeSend(ws, { type: 'error', code: 'INVALID_PARAMS', message: 'matchId and non-negative integer since are required' })
    ws.close(4400, 'invalid parameters')
    return
  }

  const match = await prisma.match.findUnique({ where: { id: matchId }, select: { id: true } })
  if (!match) {
    safeSend(ws, { type: 'error', code: 'MATCH_NOT_FOUND', message: `match "${matchId}" not found` })
    ws.close(4404, 'match not found')
    return
  }

  const state: ClientState = {
    ws,
    matchId,
    replaying: true,
    buffer: [],
    lastSentSeq: since,
  }
  room(matchId).add(state)

  ws.on('close', () => dropClient(state))
  ws.on('error', () => dropClient(state))

  try {
    const replay = await getBallsSince(matchId, since, REPLAY_LIMIT)
    for (const ball of replay) {
      if (!safeSend(ws, toBallEvent(ball))) {
        dropClient(state)
        return
      }
      state.lastSentSeq = ball.seq
    }

    // Flush live events buffered during replay, in seq order, deduplicated.
    state.buffer.sort((a, b) => a.seq - b.seq)
    for (const ball of state.buffer) {
      if (ball.seq > state.lastSentSeq && safeSend(ws, toBallEvent(ball))) {
        state.lastSentSeq = ball.seq
      }
    }
  } catch (err) {
    safeSend(ws, { type: 'error', code: 'REPLAY_FAILED', message: 'failed to load ball history' })
    dropClient(state)
    // eslint-disable-next-line no-console
    console.error('[ws] replay failed:', err)
    return
  }

  state.buffer = []
  state.replaying = false
}

/** Deliver a persisted ball to every connected client of that match. */
export function broadcastToMatch(matchId: string, ball: Ball): void {
  // Wicket push alerts — fire-and-forget, never blocks fan-out. The push
  // module dedupes per match+seq and no-ops when VAPID is unconfigured.
  if (ball.wickets > 0) {
    void notifyWicket(matchId, ball)
  }
  const set = rooms.get(matchId)
  if (!set) return
  for (const state of set) {
    if (state.replaying) {
      state.buffer.push(ball)
    } else if (!safeSend(state.ws, toBallEvent(ball))) {
      dropClient(state)
    }
  }
}

export interface ChatEventPayload {
  type: 'chat'
  message: {
    id: string
    matchId: string
    userName: string
    text: string
    createdAt: string
  }
}

/**
 * Deliver an approved chat message to every client of the match.
 * Chat events are independent of ball seq/replay — sent live to all room
 * members regardless of replay state (history is served via REST).
 */
export function broadcastChatToMatch(matchId: string, message: ChatMessageDtoLike): void {
  const set = rooms.get(matchId)
  if (!set) return
  const payload: ChatEventPayload = {
    type: 'chat',
    message: {
      id: message.id,
      matchId: message.matchId,
      userName: message.userName,
      text: message.text,
      createdAt: message.createdAt.toISOString(),
    },
  }
  for (const state of set) {
    if (!safeSend(state.ws, payload)) {
      dropClient(state)
    }
  }
}

interface ChatMessageDtoLike {
  id: string
  matchId: string
  userName: string
  text: string
  createdAt: Date
}

export interface CommentaryEventPayload {
  type: 'commentary'
  commentary: {
    id: string
    ballId: string
    matchId: string
    text: string
    createdAt: string
  }
}

/**
 * Deliver a persisted AI commentary line to every client of the match.
 * Commentary events are independent of ball seq/replay — sent live to all
 * room members (history is served via REST).
 */
export function broadcastCommentaryToMatch(
  matchId: string,
  commentary: {
    id: string
    ballId: string
    matchId: string
    text: string
    createdAt: Date
  },
): void {
  const set = rooms.get(matchId)
  if (!set) return
  const payload: CommentaryEventPayload = {
    type: 'commentary',
    commentary: {
      id: commentary.id,
      ballId: commentary.ballId,
      matchId: commentary.matchId,
      text: commentary.text,
      createdAt: commentary.createdAt.toISOString(),
    },
  }
  for (const state of set) {
    if (!safeSend(state.ws, payload)) {
      dropClient(state)
    }
  }
}

export function attachWebSocketServer(httpServer: Server): WebSocketServer {
  const wss = new WebSocketServer({ server: httpServer, path: '/ws' })

  wss.on('connection', (ws, request) => {
    const url = request.url ?? '/ws'
    void handleConnection(ws, url).catch((err) => {
      // eslint-disable-next-line no-console
      console.error('[ws] connection handler failed:', err)
      try {
        ws.close(1011, 'internal error')
      } catch {
        /* ignore */
      }
    })
  })

  // eslint-disable-next-line no-console
  console.log('WebSocket server attached (path /ws)')

  return wss
}
