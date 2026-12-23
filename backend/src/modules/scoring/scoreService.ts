// DB-backed score derivation. All figures are computed from persisted ball
// records — never from in-memory counters — so score and replay stay consistent.

import { prisma } from '../../config/database.js'
import { deriveMatchScore, type BallRecord, type MatchScore } from './engine.js'
import type { PrismaClient } from '../../generated/prisma/client.js'

export async function getMatchScore(matchId: string): Promise<{
  match: { id: string; teamOne: string; teamTwo: string; status: string; oversPerInnings: number | null; currentInnings: number } | null
  score: MatchScore | null
}> {
  const match = await prisma.match.findUnique({ where: { id: matchId } })
  if (!match) return { match: null, score: null }

  const balls = await prisma.ball.findMany({
    where: { matchId },
    orderBy: { seq: 'asc' },
    select: {
      seq: true,
      innings: true,
      over: true,
      ballInOver: true,
      runs: true,
      extras: true,
      wickets: true,
      deliveryKind: true,
    },
  })

  const oversPerInnings = match.oversPerInnings ?? 20
  return {
    match: {
      id: match.id,
      teamOne: match.teamOne,
      teamTwo: match.teamTwo,
      status: match.status,
      oversPerInnings: match.oversPerInnings,
      currentInnings: match.currentInnings,
    },
    score: deriveMatchScore(balls, oversPerInnings),
  }
}

export interface MatchListItem {
  match: {
    id: string
    teamOne: string
    teamTwo: string
    venue: string | null
    status: string
    scheduledStart: Date | null
    oversPerInnings: number | null
    currentInnings: number
    createdAt: Date
  }
  score: {
    currentInnings: number
    current: MatchScore['current']
  } | null
}

const STATUS_ORDER: Record<string, number> = {
  LIVE: 0,
  SCHEDULED: 1,
  COMPLETED: 2,
  ABANDONED: 3,
}

/**
 * List all persisted matches with their live score snapshot.
 * Two queries total — matches, then one batched ball fetch — so the list
 * stays O(1) in queries regardless of match count. `client` is injectable
 * for tests; production callers use the shared prisma instance.
 */
export async function listMatchScores(
  client: PrismaClient = prisma,
): Promise<MatchListItem[]> {
  const matches = await client.match.findMany({
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  })
  if (matches.length === 0) return []

  const balls = await client.ball.findMany({
    where: { matchId: { in: matches.map((m) => m.id) } },
    orderBy: { seq: 'asc' },
    select: {
      matchId: true,
      seq: true,
      innings: true,
      over: true,
      ballInOver: true,
      runs: true,
      extras: true,
      wickets: true,
      deliveryKind: true,
    },
  })

  const ballsByMatch = new Map<string, BallRecord[]>()
  for (const b of balls) {
    const list = ballsByMatch.get(b.matchId)
    const record: BallRecord = {
      seq: b.seq,
      innings: b.innings,
      over: b.over,
      ballInOver: b.ballInOver,
      runs: b.runs,
      extras: b.extras,
      wickets: b.wickets,
      deliveryKind: b.deliveryKind,
    }
    if (list) list.push(record)
    else ballsByMatch.set(b.matchId, [record])
  }

  const items = matches.map((m) => {
    const oversPerInnings = m.oversPerInnings ?? 20
    const score = deriveMatchScore(ballsByMatch.get(m.id) ?? [], oversPerInnings)
    return {
      match: {
        id: m.id,
        teamOne: m.teamOne,
        teamTwo: m.teamTwo,
        venue: m.venue,
        status: m.status,
        scheduledStart: m.scheduledStart,
        oversPerInnings: m.oversPerInnings,
        currentInnings: m.currentInnings,
        createdAt: m.createdAt,
      },
      score: { currentInnings: score.currentInnings, current: score.current },
    }
  })

  // LIVE first, then scheduled, completed, abandoned; stable by createdAt.
  return items.sort(
    (a, b) =>
      (STATUS_ORDER[a.match.status] ?? 9) - (STATUS_ORDER[b.match.status] ?? 9),
  )
}
