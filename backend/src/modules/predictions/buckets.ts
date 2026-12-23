// Prediction bucket & points logic — pure functions, unit-testable.

import { PredictionBucket } from '../../generated/prisma/enums.js'

export const PREDICTION_BUCKETS = [
  PredictionBucket.ZERO_TO_FIVE,
  PredictionBucket.SIX_TO_TEN,
  PredictionBucket.ELEVEN_PLUS,
] as const

/** Ordered low → high; adjacency is defined by position in this list. */
const BUCKET_ORDER: PredictionBucket[] = [...PREDICTION_BUCKETS]

export function bucketForRuns(totalRuns: number): PredictionBucket {
  if (totalRuns <= 5) return PredictionBucket.ZERO_TO_FIVE
  if (totalRuns <= 10) return PredictionBucket.SIX_TO_TEN
  return PredictionBucket.ELEVEN_PLUS
}

export function isAdjacentBucket(a: PredictionBucket, b: PredictionBucket): boolean {
  return Math.abs(BUCKET_ORDER.indexOf(a) - BUCKET_ORDER.indexOf(b)) === 1
}

/**
 * Scoring: exact bucket = 10 pts, adjacent bucket = 3 pts, otherwise 0.
 */
export function pointsForPrediction(
  predicted: PredictionBucket,
  actual: PredictionBucket,
): number {
  if (predicted === actual) return 10
  if (isAdjacentBucket(predicted, actual)) return 3
  return 0
}
