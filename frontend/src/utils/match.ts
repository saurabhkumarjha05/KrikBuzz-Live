import type { BallDto } from '../types/match'

/** Broadcast over label: backend `over` is 0-based → "16.4" display. */
export function overLabel(ball: Pick<BallDto, 'over' | 'ballInOver'>): string {
  return `${ball.over + 1}.${ball.ballInOver}`
}

/** "1st"/"2nd"/"3rd"/"10th" ordinal suffix for innings numbers. */
export function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd']
  const v = n % 100
  return n + (s[(v - 20) % 10] ?? s[v] ?? s[0])
}

/** Innings number within its 2-innings cycle (demo match cycles repeat). */
export function inningsInCycle(innings: number): number {
  return ((innings - 1) % 2) + 1
}

/** Chip text for a delivery outcome — factual, never invented. */
export function deliveryChipLabel(ball: Pick<BallDto, 'totalRuns' | 'wickets'>): string {
  if (ball.wickets > 0) return 'W'
  return String(ball.totalRuns)
}

/** Short factual outcome phrase for a delivery (used when no AI commentary). */
export function deliveryOutcome(ball: BallDto): string {
  if (ball.wickets > 0) return 'Wicket'
  if (ball.totalRuns === 0) return 'Dot ball'
  return `${ball.totalRuns} run${ball.totalRuns === 1 ? '' : 's'}`
}
