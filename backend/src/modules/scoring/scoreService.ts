// DB-backed score derivation. All figures are computed from persisted ball
// records — never from in-memory counters — so score and replay stay consistent.
//
// Performance: deriveMatchScore is O(total balls). The demo match is
// perpetual, so re-deriving on every poll would scan an ever-growing table.
// Scores are therefore cached per match keyed by MAX(seq): balls are
// append-only with monotonic seq, so an unchanged max seq guarantees an
// identical result. A changed seq (or oversPerInnings) triggers exactly one
// re-derivation. The max-seq probe is a single index-backed aggregate.

import { prisma } from '../../config/database.js'
import { deriveMatchScore, type BallRecord, type MatchScore } from './engine.js'
import type { PrismaClient } from '../../generated/prisma/client.js'

const BALL_SCORE_SELECT = {
  seq: true,
  innings: true,
  over: true,
  ballInOver: true,
  runs: true,
  extras: true,
  wickets: true,
  deliveryKind: true,
} as const

interface ScoreCacheEntry {
  maxSeq: number
  ballCount: number
  oversPerInnings: number
  score: MatchScore
}

// Bounded: matches are few, but cap defensively against unbounded growth.
const SCORE_CACHE_MAX = 100
const scoreCache = new Map<string, ScoreCacheEntry>()

interface MatchLike {
  id: string
  oversPerInnings: number | null
}

/**
 * Derive (or reuse) the MatchScore for a match. Cost when unchanged:
 * one MAX(seq) aggregate — O(log n) index probe. Cost when a new ball
 * landed: one bounded-column scan of that match's balls, O(balls in match).
 */
export async function scoreForMatch(
  match: MatchLike,
  client: PrismaClient = prisma,
): Promise<MatchScore> {
  const oversPerInnings = match.oversPerInnings ?? 20
  const agg = await client.ball.aggregate({
    where: { matchId: match.id },
    _max: { seq: true },
    _count: { seq: true },
  })
  const maxSeq = agg._max.seq ?? 0
  const ballCount = agg._count.seq

  const cached = scoreCache.get(match.id)
  if (
    cached &&
    cached.maxSeq === maxSeq &&
    cached.ballCount === ballCount &&
    cached.oversPerInnings === oversPerInnings
  ) {
    return cached.score
  }

  const balls = await client.ball.findMany({
    where: { matchId: match.id },
    orderBy: { seq: 'asc' },
    select: BALL_SCORE_SELECT,
  })
  const score = deriveMatchScore(balls, oversPerInnings)

  if (scoreCache.size >= SCORE_CACHE_MAX) scoreCache.clear()
  scoreCache.set(match.id, { maxSeq, ballCount, oversPerInnings, score })
  return score
}

export async function getMatchScore(matchId: string): Promise<{
  match: { id: string; teamOne: string; teamTwo: string; status: string; oversPerInnings: number | null; currentInnings: number } | null
  score: MatchScore | null
}> {
  const match = await prisma.match.findUnique({
    where: { id: matchId },
    select: {
      id: true,
      teamOne: true,
      teamTwo: true,
      status: true,
      oversPerInnings: true,
      currentInnings: true,
    },
  })
  if (!match) return { match: null, score: null }

  const score = await scoreForMatch(match)
  return {
    match: {
      id: match.id,
      teamOne: match.teamOne,
      teamTwo: match.teamTwo,
      status: match.status,
      oversPerInnings: match.oversPerInnings,
      currentInnings: match.currentInnings,
    },
    score,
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
  ARCHIVED: 4,
}

/**
 * List all persisted matches with their live score snapshot.
 * Queries: matches + one grouped MAX(seq) probe + ball rows only for
 * matches whose score actually changed since the last call — so the list
 * stays flat as ball history grows. `client` is injectable for tests;
 * production callers use the shared prisma instance.
 */
export async function listMatchScores(
  client: PrismaClient = prisma,
): Promise<MatchListItem[]> {
  const matches = await client.match.findMany({
    // ARCHIVED matches are hidden from the public list — they remain fully
    // readable via direct summary/ball endpoints for audit purposes.
    where: { status: { not: 'ARCHIVED' } },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      teamOne: true,
      teamTwo: true,
      venue: true,
      status: true,
      scheduledStart: true,
      oversPerInnings: true,
      currentInnings: true,
      createdAt: true,
    },
  })
  if (matches.length === 0) return []

  const matchIds = matches.map((m) => m.id)
  const maxSeqRows = await client.ball.groupBy({
    by: ['matchId'],
    where: { matchId: { in: matchIds } },
    _max: { seq: true },
    _count: { seq: true },
  })
  const tailByMatch = new Map(
    maxSeqRows.map((r) => [
      r.matchId,
      { maxSeq: r._max.seq ?? 0, ballCount: r._count.seq },
    ]),
  )

  // Only re-derive matches whose ball tail moved (or overs config changed).
  const changed = matches.filter((m) => {
    const overs = m.oversPerInnings ?? 20
    const tail = tailByMatch.get(m.id) ?? { maxSeq: 0, ballCount: 0 }
    const cached = scoreCache.get(m.id)
    return (
      !cached ||
      cached.maxSeq !== tail.maxSeq ||
      cached.ballCount !== tail.ballCount ||
      cached.oversPerInnings !== overs
    )
  })

  if (changed.length > 0) {
    const balls = await client.ball.findMany({
      where: { matchId: { in: changed.map((m) => m.id) } },
      orderBy: { seq: 'asc' },
      select: { ...BALL_SCORE_SELECT, matchId: true },
    })

    const ballsByMatch = new Map<string, BallRecord[]>()
    for (const b of balls) {
      const { matchId: _matchId, ...record } = b
      const list = ballsByMatch.get(b.matchId)
      if (list) list.push(record)
      else ballsByMatch.set(b.matchId, [record])
    }

    for (const m of changed) {
      const overs = m.oversPerInnings ?? 20
      const tail = tailByMatch.get(m.id) ?? { maxSeq: 0, ballCount: 0 }
      const score = deriveMatchScore(ballsByMatch.get(m.id) ?? [], overs)
      if (scoreCache.size >= SCORE_CACHE_MAX) scoreCache.clear()
      scoreCache.set(m.id, {
        maxSeq: tail.maxSeq,
        ballCount: tail.ballCount,
        oversPerInnings: overs,
        score,
      })
    }
  }

  const items = matches.map((m) => {
    const score = scoreCache.get(m.id)?.score ?? null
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
      score: score
        ? { currentInnings: score.currentInnings, current: score.current }
        : null,
    }
  })

  // LIVE first, then scheduled, completed, abandoned; stable by createdAt.
  return items.sort(
    (a, b) =>
      (STATUS_ORDER[a.match.status] ?? 9) - (STATUS_ORDER[b.match.status] ?? 9),
  )
}
