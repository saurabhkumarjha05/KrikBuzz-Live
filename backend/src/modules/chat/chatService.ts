// Fan chat service — moderation → persist → broadcast ordering is strict:
// a message is only ever broadcast after its APPROVED row is committed,
// and rejected/failed messages never reach the public feed.

import { prisma } from '../../config/database.js'
import { ModerationStatus } from '../../generated/prisma/enums.js'
import { AppError } from '../../utils/AppError.js'
import {
  ModerationRejectedError,
  ModerationUnavailableError,
  getModerator,
  type ModerationProvider,
} from './moderation.js'

export interface ChatMessageDto {
  id: string
  matchId: string
  userName: string
  text: string
  moderationStatus: ModerationStatus
  createdAt: Date
}

function toDto(msg: {
  id: string
  matchId: string
  text: string
  moderationStatus: ModerationStatus
  createdAt: Date
  user: { name: string }
}): ChatMessageDto {
  return {
    id: msg.id,
    matchId: msg.matchId,
    userName: msg.user.name,
    text: msg.text,
    moderationStatus: msg.moderationStatus,
    createdAt: msg.createdAt,
  }
}

export async function submitChatMessage(
  input: { userId: string; matchId: string; text: string },
  moderator: ModerationProvider = getModerator(),
): Promise<ChatMessageDto> {
  const match = await prisma.match.findUnique({
    where: { id: input.matchId },
    select: { id: true },
  })
  if (!match) throw new AppError(404, 'MATCH_NOT_FOUND', 'Match not found')

  let verdict
  try {
    verdict = await moderator.moderate(input.text)
  } catch (err) {
    if (err instanceof ModerationUnavailableError) {
      throw new AppError(503, 'MODERATION_UNAVAILABLE', 'Chat moderation is temporarily unavailable')
    }
    throw err
  }

  if (!verdict.approved) {
    throw new ModerationRejectedError(verdict.reason ?? 'Message rejected by moderation')
  }

  const message = await prisma.chatMessage.create({
    data: {
      userId: input.userId,
      matchId: input.matchId,
      text: input.text,
      moderationStatus: ModerationStatus.APPROVED,
    },
    include: { user: { select: { name: true } } },
  })

  return toDto(message)
}

/** Chronological approved-message history with cursor pagination. */
export async function listChatHistory(
  matchId: string,
  opts: { before?: Date; limit?: number } = {},
): Promise<ChatMessageDto[]> {
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 100)
  const messages = await prisma.chatMessage.findMany({
    where: {
      matchId,
      moderationStatus: ModerationStatus.APPROVED,
      ...(opts.before ? { createdAt: { lt: opts.before } } : {}),
    },
    orderBy: { createdAt: 'desc' },
    take: limit,
    include: { user: { select: { name: true } } },
  })
  // Return chronological (oldest → newest) within the page.
  return messages.reverse().map(toDto)
}
