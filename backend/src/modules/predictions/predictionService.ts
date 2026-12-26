// Prediction submission — validates cricket-state rules before insert.
// Over numbering is zero-based, matching Ball.over.

import { prisma } from '../../config/database.js'
import { PredictionBucket, PredictionStatus } from '../../generated/prisma/enums.js'
import { scoreForMatch } from '../scoring/scoreService.js'
import { AppError } from '../../utils/AppError.js'

export interface SubmitPredictionInput {
  userId: string
  matchId: string
  innings: number
  over: number
  bucket: PredictionBucket
}

export async function submitPrediction(input: SubmitPredictionInput) {
  const match = await prisma.match.findUnique({
    where: { id: input.matchId },
    select: { id: true, oversPerInnings: true },
  })
  if (!match) throw new AppError(404, 'MATCH_NOT_FOUND', 'Match not found')

  const oversPerInnings = match.oversPerInnings ?? 20
  if (input.over < 0 || input.over >= oversPerInnings) {
    throw new AppError(400, 'INVALID_OVER', `Over must be between 0 and ${oversPerInnings - 1}`)
  }
  if (input.innings < 1) {
    throw new AppError(400, 'INVALID_INNINGS', 'Innings must be >= 1')
  }

  // Cached score derivation — full ball scan only when the match's ball
  // tail actually moved since the last call.
  const score = await scoreForMatch(match)
  if (input.innings > score.currentInnings) {
    throw new AppError(400, 'INVALID_INNINGS', 'Cannot predict a future innings')
  }

  const inningsState = score.innings.find((s) => s.innings === input.innings)
  if (inningsState?.isComplete) {
    throw new AppError(409, 'INNINGS_COMPLETE', 'This innings has already finished')
  }

  // Over has started if ANY persisted ball carries its coordinates —
  // including extras, which share the next legal slot's over. Indexed
  // lookup on (matchId, innings, over) instead of a full-history scan.
  const overStartedBall = await prisma.ball.findFirst({
    where: { matchId: input.matchId, innings: input.innings, over: input.over },
    select: { id: true },
  })
  if (overStartedBall) {
    throw new AppError(409, 'OVER_LOCKED', 'This over has already started')
  }

  try {
    return await prisma.prediction.create({
      data: {
        userId: input.userId,
        matchId: input.matchId,
        innings: input.innings,
        over: input.over,
        bucket: input.bucket,
        points: 0,
        status: PredictionStatus.PENDING,
      },
    })
  } catch (err) {
    if (
      typeof err === 'object' &&
      err !== null &&
      'code' in err &&
      (err as { code?: string }).code === 'P2002'
    ) {
      throw new AppError(409, 'DUPLICATE_PREDICTION', 'You already predicted this over')
    }
    throw err
  }
}
