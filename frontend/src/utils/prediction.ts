// Prediction-window logic — derived from authoritative summary + ball data.
// Over numbering is zero-based and identical to Ball.over / the backend's
// prediction contract. An over is "started" (locked) once ANY persisted
// ball carries its coordinates — including extras, matching the backend.

import type { BallDto, MatchSummaryResponse } from '../types/match'
import type { PredictionBucket } from '../types/prediction'

export interface PredictionWindow {
  innings: number
  /** 0-based over index — submit verbatim to the API. */
  over: number
}

export const BUCKETS: ReadonlyArray<{
  value: PredictionBucket
  label: string
  hint: string
}> = [
  { value: 'ZERO_TO_FIVE', label: '0–5', hint: 'Tight / low-scoring over' },
  { value: 'SIX_TO_TEN', label: '6–10', hint: 'Balanced scoring over' },
  { value: 'ELEVEN_PLUS', label: '11+', hint: 'Big hitting over' },
]

/** Real backend scoring: exact bucket = 10 pts, adjacent = 3 pts. */
export const POINTS_RULES = 'Exact bucket: +10 pts • Adjacent bucket: +3 pts • Otherwise: 0'

export function bucketLabel(bucket: PredictionBucket): string {
  return BUCKETS.find((b) => b.value === bucket)?.label ?? bucket
}

/** 1-based broadcast label for display, e.g. over 0 → "Over 1". */
export function overDisplayName(over: number): string {
  return `Over ${over + 1}`
}

/**
 * The next predictable over = first over index of the current innings that
 * has no persisted ball yet. Because the simulator bowls overs sequentially
 * this equals (highest over index seen in the innings) + 1.
 *
 * Returns null when there is no open window: match not playable, innings
 * complete, or all overs bowled.
 */
export function nextPredictionWindow(
  summary: MatchSummaryResponse,
  balls: BallDto[],
): PredictionWindow | null {
  const { match, score } = summary
  if (match.status === 'COMPLETED' || match.status === 'ABANDONED') return null

  const current = score.current
  if (!current || current.isComplete) return null

  const oversPerInnings = match.oversPerInnings ?? 20
  let maxOver = -1
  for (const b of balls) {
    if (b.innings === current.innings && b.over > maxOver) maxOver = b.over
  }
  const nextOver = maxOver + 1
  if (nextOver >= oversPerInnings) return null
  return { innings: current.innings, over: nextOver }
}
