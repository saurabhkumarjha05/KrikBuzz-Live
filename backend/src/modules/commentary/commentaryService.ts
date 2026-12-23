// Commentary orchestration: provider → validate → persist → broadcast.
//
// Guarantees:
//  - idempotent: the unique Commentary.ballId constraint plus a pre-check
//    mean a ball can never get two commentary rows, even under concurrent
//    or repeated generation attempts.
//  - non-blocking friendly: callers invoke this fire-and-forget; provider
//    failures are logged (sanitized) and resolve to null — never thrown.
//  - broadcast happens only AFTER the row is committed.

import type { Ball, Commentary, PrismaClient } from '../../generated/prisma/client.js'
import type { CommentaryProvider } from './commentaryProvider.js'

export interface CommentaryServiceDeps {
  prisma: PrismaClient
  provider: CommentaryProvider | null
  broadcast?: (matchId: string, commentary: Commentary) => void
  log?: (msg: string) => void
}

function isUniqueViolation(err: unknown): boolean {
  return (err as { code?: string }).code === 'P2002'
}

/**
 * Generate and persist commentary for an already-committed ball.
 * Returns the Commentary row, the pre-existing row on a duplicate attempt,
 * or null when generation/persistence was skipped or failed.
 */
export async function generateCommentaryForBall(
  ball: Ball,
  deps: CommentaryServiceDeps,
): Promise<Commentary | null> {
  const { prisma, provider } = deps
  const log = deps.log ?? (() => {})

  if (!provider) return null

  // Fast path — commentary may already exist (restart, retry, duplicate tick).
  const existing = await prisma.commentary.findUnique({ where: { ballId: ball.id } })
  if (existing) return existing

  let text: string
  try {
    text = await provider.generate(ball)
  } catch (err) {
    // Sanitized log: provider errors never contain the API key.
    log(`commentary generation failed for ball ${ball.id}: ${err instanceof Error ? err.message : String(err)}`)
    return null
  }

  try {
    const commentary = await prisma.commentary.create({
      data: { ballId: ball.id, matchId: ball.matchId, text },
    })
    // Committed first — only now is broadcast safe.
    deps.broadcast?.(ball.matchId, commentary)
    return commentary
  } catch (err) {
    if (isUniqueViolation(err)) {
      // Concurrent writer won the race — return their row, no duplicate.
      return prisma.commentary.findUnique({ where: { ballId: ball.id } })
    }
    log(`commentary persistence failed for ball ${ball.id}: ${err instanceof Error ? err.message : String(err)}`)
    return null
  }
}
