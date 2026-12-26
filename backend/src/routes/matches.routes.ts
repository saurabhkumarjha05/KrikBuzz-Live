import { Router } from 'express'
import { z } from 'zod'
import { getBallsSince, getBallTail } from '../repositories/ball.repository.js'
import { prisma } from '../config/database.js'
import { getMatchScore, listMatchScores } from '../modules/scoring/scoreService.js'
import { submitPrediction } from '../modules/predictions/predictionService.js'
import { getLeaderboard } from '../modules/leaderboard/leaderboardService.js'
import { submitChatMessage, listChatHistory } from '../modules/chat/chatService.js'
import { chatRateLimit } from '../modules/chat/rateLimit.js'
import { askRateLimit } from '../modules/ask/rateLimit.js'
import { answerMatchQuestion } from '../modules/ask/askService.js'
import { getAskMatchProvider } from '../modules/ask/askProvider.js'
import { ModerationRejectedError } from '../modules/chat/moderation.js'
import { toBallEvent, broadcastChatToMatch } from '../websocket/index.js'
import { validate } from '../middleware/validate.js'
import { requireAuth, requireRole } from '../middleware/auth.js'
import { AppError } from '../utils/AppError.js'
import { PredictionBucket } from '../generated/prisma/enums.js'
import type { Ball } from '../generated/prisma/client.js'

export const matchesRouter = Router()

const sinceQuery = z.object({
  since: z.coerce.number().int().min(0).default(0),
})

const tailQuery = z.object({
  take: z.coerce.number().int().min(1).max(1000).default(50),
})

const predictionBody = z.object({
  innings: z.number().int().min(1),
  over: z.number().int().min(0),
  bucket: z.enum(PredictionBucket),
})

const chatBody = z.object({
  text: z.string().trim().min(1).max(500),
})

const chatQuery = z.object({
  before: z.coerce.date().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
})

const commentaryQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
})

const askBody = z.object({
  question: z.string().trim().min(1).max(500),
})

function toBallDto(ball: Ball) {
  const { type: _type, ...rest } = toBallEvent(ball)
  return rest
}

function serializePrediction(p: {
  id: string
  userId: string
  matchId: string
  innings: number
  over: number
  bucket: PredictionBucket
  points: number
  status: string
  createdAt: Date
}) {
  return {
    id: p.id,
    userId: p.userId,
    matchId: p.matchId,
    innings: p.innings,
    over: p.over,
    bucket: p.bucket,
    points: p.points,
    status: p.status,
    createdAt: p.createdAt,
  }
}

// GET /api/matches → { matches: [...] } — all persisted matches with a
// compact live-score snapshot. Public; ordered LIVE first.
matchesRouter.get('/', async (_req, res, next) => {
  try {
    const matches = await listMatchScores()
    res.json({ matches })
  } catch (err) {
    next(err)
  }
})

// GET /api/matches/:id/balls?since=<seq> → { balls: [...] }
matchesRouter.get(
  '/:id/balls',
  validate({ query: sinceQuery }),
  async (req, res, next) => {
    try {
      const id = req.params.id as string
      const { since } = (res.locals.validated as { query: { since: number } }).query
      const balls = await getBallsSince(id, since)
      res.json({ balls: balls.map((b) => toBallDto(b)) })
    } catch (err) {
      next(err)
    }
  },
)

// GET /api/matches/:id/balls/tail?take=<n> → newest n balls (ascending) + maxSeq.
// Bounded alternative to paging the full history for tail-only consumers.
matchesRouter.get(
  '/:id/balls/tail',
  validate({ query: tailQuery }),
  async (req, res, next) => {
    try {
      const id = req.params.id as string
      const { take } = (res.locals.validated as { query: { take: number } }).query
      const balls = await getBallTail(id, take)
      res.json({
        balls: balls.map((b) => toBallDto(b)),
        maxSeq: balls.length > 0 ? balls[balls.length - 1]!.seq : 0,
      })
    } catch (err) {
      next(err)
    }
  },
)

// GET /api/matches/:id/summary → score derived from persisted balls
matchesRouter.get('/:id/summary', async (req, res, next) => {
  try {
    const { match, score } = await getMatchScore(req.params.id as string)
    if (!match) throw new AppError(404, 'MATCH_NOT_FOUND', 'Match not found')
    res.json({ match, score })
  } catch (err) {
    next(err)
  }
})

// POST /api/matches/:id/predictions — FAN only. Points/status are
// server-controlled and never client input.
matchesRouter.post(
  '/:id/predictions',
  requireAuth,
  requireRole('FAN'),
  validate({ body: predictionBody }),
  async (req, res, next) => {
    try {
      const matchId = req.params.id as string
      const { body } = res.locals.validated as {
        body: { innings: number; over: number; bucket: PredictionBucket }
      }
      const prediction = await submitPrediction({
        userId: req.user!.id,
        matchId,
        ...body,
      })
      res.status(201).json({ prediction: serializePrediction(prediction) })
    } catch (err) {
      next(err)
    }
  },
)

// POST /api/matches/:id/chat — FAN only, rate-limited, AI-moderated.
// Order: auth → role → rate limit → validation → moderation → persist → broadcast.
matchesRouter.post(
  '/:id/chat',
  requireAuth,
  requireRole('FAN'),
  chatRateLimit,
  validate({ body: chatBody }),
  async (req, res, next) => {
    try {
      const matchId = req.params.id as string
      const { text } = (res.locals.validated as { body: { text: string } }).body
      const message = await submitChatMessage({ userId: req.user!.id, matchId, text })
      // Persisted (APPROVED) first — only now broadcast to match room.
      broadcastChatToMatch(matchId, message)
      res.status(201).json({ message })
    } catch (err) {
      if (err instanceof ModerationRejectedError) {
        next(
          new AppError(
            422,
            'MODERATION_REJECTED',
            err.reason || 'Message rejected by moderation',
          ),
        )
        return
      }
      next(err)
    }
  },
)

// GET /api/matches/:id/chat — approved-message history, chronological pages.
matchesRouter.get(
  '/:id/chat',
  validate({ query: chatQuery }),
  async (req, res, next) => {
    try {
      const matchId = req.params.id as string
      const { before, limit } = (res.locals.validated as {
        query: { before?: Date; limit: number }
      }).query
      const messages = await listChatHistory(matchId, { before, limit })
      res.json({ messages })
    } catch (err) {
      next(err)
    }
  },
)

// GET /api/matches/:id/commentary — recent persisted AI commentary lines,
// returned in chronological order (latest `limit` rows, then reversed).
matchesRouter.get(
  '/:id/commentary',
  validate({ query: commentaryQuery }),
  async (req, res, next) => {
    try {
      const matchId = req.params.id as string
      const { limit } = (res.locals.validated as { query: { limit: number } }).query
      const rows = await prisma.commentary.findMany({
        where: { matchId },
        orderBy: { createdAt: 'desc' },
        take: limit,
        select: { id: true, ballId: true, matchId: true, text: true, createdAt: true },
      })
      res.json({ commentaries: rows.reverse() })
    } catch (err) {
      next(err)
    }
  },
)

// POST /api/matches/:id/ask — guest-accessible match QA. IP rate-limited;
// deterministic intents never touch the LLM, unsupported topics are refused.
matchesRouter.post(
  '/:id/ask',
  askRateLimit,
  validate({ body: askBody }),
  async (req, res, next) => {
    try {
      const matchId = req.params.id as string
      const { question } = (res.locals.validated as { body: { question: string } }).body
      const { answer } = await answerMatchQuestion(matchId, question, {
        prisma,
        provider: getAskMatchProvider(),
      })
      res.json({ answer })
    } catch (err) {
      next(err)
    }
  },
)

// GET /api/matches/:id/leaderboard — public read of SETTLED predictions.
matchesRouter.get('/:id/leaderboard', async (req, res, next) => {
  try {
    const matchId = req.params.id as string
    const match = await prisma.match.findUnique({
      where: { id: matchId },
      select: { id: true },
    })
    if (!match) throw new AppError(404, 'MATCH_NOT_FOUND', 'Match not found')
    const leaderboard = await getLeaderboard(matchId)
    res.json({ matchId, leaderboard })
  } catch (err) {
    next(err)
  }
})
