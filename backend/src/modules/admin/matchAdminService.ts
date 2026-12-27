// ADMIN-only local match management.
//
// Lifecycle rules (deliberately conservative):
//  - The permanent demo match (id "demo") is fully immutable through this
//    API — no metadata edits, status changes or archiving.
//  - There is NO delete endpoint. Archiving (status → ARCHIVED) is the only
//    removal path; it preserves balls, predictions, chat and commentary.
//  - ARCHIVED is applied via the archive endpoint only — PATCH can never
//    set it, so the LIVE/ball guards below cannot be bypassed.
//  - A LIVE match cannot be archived; it must first be moved to COMPLETED or
//    ABANDONED via PATCH. Balls are never modified or removed by any
//    management operation.
//  - Provider matches live in provider_* tables and are never touched here.

import { randomUUID } from 'node:crypto'
import { prisma } from '../../config/database.js'
import { AppError } from '../../utils/AppError.js'
import { scoreForMatch } from '../scoring/scoreService.js'
import type { PrismaClient } from '../../generated/prisma/client.js'
import type { MatchStatus } from '../../generated/prisma/enums.js'

/** Permanent demo match — protected from every mutation. */
export const PROTECTED_MATCH_ID = 'demo'

const ARCHIVABLE_STATUSES: MatchStatus[] = ['SCHEDULED', 'COMPLETED', 'ABANDONED']

export interface CreateMatchInput {
  id?: string
  teamOne: string
  teamTwo: string
  venue?: string | null
  scheduledStart?: Date | null
  oversPerInnings?: number | null
  status?: 'SCHEDULED' | 'COMPLETED' | 'ABANDONED'
}

export interface UpdateMatchInput {
  teamOne?: string
  teamTwo?: string
  venue?: string | null
  scheduledStart?: Date | null
  oversPerInnings?: number | null
  status?: 'SCHEDULED' | 'LIVE' | 'COMPLETED' | 'ABANDONED'
}

const MATCH_SELECT = {
  id: true,
  teamOne: true,
  teamTwo: true,
  venue: true,
  status: true,
  scheduledStart: true,
  oversPerInnings: true,
  currentInnings: true,
  metadata: true,
  createdAt: true,
  updatedAt: true,
  _count: { select: { balls: true } },
} as const

function toAdminMatchDto(m: {
  id: string
  teamOne: string
  teamTwo: string
  venue: string | null
  status: MatchStatus
  scheduledStart: Date | null
  oversPerInnings: number | null
  currentInnings: number
  metadata: unknown
  createdAt: Date
  updatedAt: Date
  _count: { balls: number }
}) {
  const { _count, ...rest } = m
  return { ...rest, ballCount: _count.balls }
}

function assertNotDemo(matchId: string): void {
  if (matchId === PROTECTED_MATCH_ID) {
    throw new AppError(
      403,
      'DEMO_MATCH_PROTECTED',
      'The demo match cannot be modified or archived',
    )
  }
}

/** All local matches including archived, with delivery counts. */
export async function listAdminMatches(client: PrismaClient = prisma) {
  const matches = await client.match.findMany({
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: MATCH_SELECT,
  })
  return matches.map(toAdminMatchDto)
}

/** Single match detail + derived score (balls untouched). */
export async function getAdminMatch(matchId: string, client: PrismaClient = prisma) {
  const match = await client.match.findUnique({
    where: { id: matchId },
    select: MATCH_SELECT,
  })
  if (!match) {
    throw new AppError(404, 'MATCH_NOT_FOUND', 'Match not found')
  }
  const score = await scoreForMatch(match, client)
  return { match: toAdminMatchDto(match), score }
}

export async function createAdminMatch(input: CreateMatchInput, client: PrismaClient = prisma) {
  const id = input.id ?? `match-${randomUUID()}`
  try {
    const match = await client.match.create({
      data: {
        id,
        teamOne: input.teamOne,
        teamTwo: input.teamTwo,
        venue: input.venue ?? null,
        scheduledStart: input.scheduledStart ?? null,
        oversPerInnings: input.oversPerInnings ?? null,
        status: input.status ?? 'SCHEDULED',
      },
      select: MATCH_SELECT,
    })
    return toAdminMatchDto(match)
  } catch (err) {
    if (
      typeof err === 'object' &&
      err !== null &&
      'code' in err &&
      (err as { code?: string }).code === 'P2002'
    ) {
      throw new AppError(409, 'MATCH_ID_TAKEN', 'A match with this id already exists')
    }
    throw err
  }
}

export async function updateAdminMatch(
  matchId: string,
  input: UpdateMatchInput,
  client: PrismaClient = prisma,
) {
  assertNotDemo(matchId)
  const existing = await client.match.findUnique({ where: { id: matchId } })
  if (!existing) {
    throw new AppError(404, 'MATCH_NOT_FOUND', 'Match not found')
  }

  const match = await client.match.update({
    where: { id: matchId },
    data: {
      ...(input.teamOne !== undefined ? { teamOne: input.teamOne } : {}),
      ...(input.teamTwo !== undefined ? { teamTwo: input.teamTwo } : {}),
      ...(input.venue !== undefined ? { venue: input.venue } : {}),
      ...(input.scheduledStart !== undefined
        ? { scheduledStart: input.scheduledStart }
        : {}),
      ...(input.oversPerInnings !== undefined
        ? { oversPerInnings: input.oversPerInnings }
        : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
    },
    select: MATCH_SELECT,
  })
  return toAdminMatchDto(match)
}

/**
 * Archive = status transition to ARCHIVED. Soft by design: every related
 * row (balls, predictions, chat, commentary) is preserved. Only non-LIVE
 * matches may be archived — a LIVE match must be completed or abandoned
 * first so no in-flight delivery stream is silently frozen.
 */
export async function archiveAdminMatch(matchId: string, client: PrismaClient = prisma) {
  assertNotDemo(matchId)
  const existing = await client.match.findUnique({ where: { id: matchId } })
  if (!existing) {
    throw new AppError(404, 'MATCH_NOT_FOUND', 'Match not found')
  }
  if (existing.status === 'ARCHIVED') {
    throw new AppError(409, 'MATCH_ALREADY_ARCHIVED', 'Match is already archived')
  }
  if (!ARCHIVABLE_STATUSES.includes(existing.status)) {
    throw new AppError(
      409,
      'MATCH_IS_LIVE',
      'A live match cannot be archived — mark it COMPLETED or ABANDONED first',
    )
  }
  const match = await client.match.update({
    where: { id: matchId },
    data: { status: 'ARCHIVED' },
    select: MATCH_SELECT,
  })
  return toAdminMatchDto(match)
}
