// Krikbuzz Live — pure cricket scoring engine.
// No database access: all functions operate on plain ball records so the
// scoring rules can be unit-tested independently of persistence.

import { DeliveryKind } from '../../generated/prisma/enums.js'

/** A ball record as persisted (or as needed for derivation). */
export interface BallRecord {
  seq: number
  innings: number
  over: number
  ballInOver: number
  runs: number
  extras: number
  wickets: number
  deliveryKind: DeliveryKind
}

export const LEGAL_DELIVERY_KINDS: ReadonlySet<DeliveryKind> = new Set([
  DeliveryKind.NORMAL,
  DeliveryKind.BYE,
  DeliveryKind.LEG_BYE,
])

export const BALLS_PER_OVER = 6
export const MAX_WICKETS_PER_INNINGS = 10

/** An innings ends on the over limit OR when all ten wickets have fallen. */
export function isInningsComplete(
  legalBalls: number,
  wickets: number,
  oversPerInnings: number,
): boolean {
  return (
    wickets >= MAX_WICKETS_PER_INNINGS ||
    legalBalls >= oversPerInnings * BALLS_PER_OVER
  )
}

export function isLegalDelivery(kind: DeliveryKind): boolean {
  return LEGAL_DELIVERY_KINDS.has(kind)
}

/** Total runs credited to the batting team (bat runs + extras). */
export function ballTotalRuns(ball: Pick<BallRecord, 'runs' | 'extras'>): number {
  return ball.runs + ball.extras
}

/** Legal deliveries in an innings = overs bowled × 6. Extras don't count. */
export function countLegalBalls(
  balls: Array<Pick<BallRecord, 'innings' | 'deliveryKind'>>,
  innings: number,
): number {
  return balls.filter((b) => b.innings === innings && isLegalDelivery(b.deliveryKind)).length
}

export function countWickets(
  balls: Array<Pick<BallRecord, 'innings' | 'wickets'>>,
  innings: number,
): number {
  return balls
    .filter((b) => b.innings === innings)
    .reduce((sum, b) => sum + b.wickets, 0)
}

export interface OverPosition {
  over: number // 0-based over index within the innings
  ballInOver: number // 1-based slot of the delivery within that over
}

/**
 * Map a legal-ball count to its over coordinates.
 * Extras (wides/no-balls) occupy the slot of the *next* legal delivery:
 * they are recorded with the same (over, ballInOver) the following legal
 * ball will use, and `seq` provides the true ordering. This is the standard
 * broadcast convention — extras do not consume a legal slot.
 */
export function overPosition(legalBallsBefore: number): OverPosition {
  return {
    over: Math.floor(legalBallsBefore / BALLS_PER_OVER),
    ballInOver: (legalBallsBefore % BALLS_PER_OVER) + 1,
  }
}

export interface InningsScore {
  innings: number
  battingTeam: 'teamOne' | 'teamTwo'
  runs: number
  wickets: number
  legalBalls: number
  overs: number // legalBalls / 6, fractional-free via overs/balls pair
  oversDisplay: string // e.g. "12.3"
  runRate: number // runs per over
  isComplete: boolean
  target: number | null // set for innings 2+ of a cycle: opponent score + 1
}

export interface MatchScore {
  innings: InningsScore[]
  currentInnings: number // absolute innings number (1-based, monotonically increasing across cycles)
  current: InningsScore | null
}

function inningsScore(
  innings: number,
  balls: BallRecord[],
  oversPerInnings: number,
  allInningsScores: InningsScore[],
): InningsScore {
  const inInnings = balls.filter((b) => b.innings === innings)
  const runs = inInnings.reduce((sum, b) => sum + ballTotalRuns(b), 0)
  const wickets = inInnings.reduce((sum, b) => sum + b.wickets, 0)
  const legalBalls = countLegalBalls(inInnings, innings)
  const oversBowled = legalBalls / BALLS_PER_OVER
  const complete = isInningsComplete(legalBalls, wickets, oversPerInnings)

  // Target for the second innings of a cycle = first innings total + 1.
  const isSecondInningsOfCycle = innings % 2 === 0
  const firstInnings = allInningsScores.find(
    (s) => s.innings === innings - 1 && innings - 1 > 0 && (innings - 1) % 2 === 1,
  )
  const target =
    isSecondInningsOfCycle && firstInnings ? firstInnings.runs + 1 : null

  return {
    innings,
    battingTeam: innings % 2 === 1 ? 'teamOne' : 'teamTwo',
    runs,
    wickets,
    legalBalls,
    overs: oversBowled,
    oversDisplay: `${Math.floor(legalBalls / BALLS_PER_OVER)}.${legalBalls % BALLS_PER_OVER}`,
    runRate: legalBalls > 0 ? (runs * BALLS_PER_OVER) / legalBalls : 0,
    isComplete: complete,
    target,
  }
}

/**
 * Derive the full match score purely from persisted ball records.
 * `balls` must be sorted by seq ascending (repository guarantees this).
 * Innings are numbered absolutely (1,2,3,…) so a perpetual demo match can
 * run repeated 2-innings cycles while seq and innings keep increasing.
 */
export function deriveMatchScore(
  balls: BallRecord[],
  oversPerInnings: number,
): MatchScore {
  const inningsNumbers = [...new Set(balls.map((b) => b.innings))].sort((a, b) => a - b)

  // Always include the next (possibly empty) innings so callers can render it.
  const lastInnings = inningsNumbers.length > 0 ? inningsNumbers[inningsNumbers.length - 1] : 0
  const nextInnings = lastInnings === 0 ? 1 : lastInnings + 1
  const allNumbers = inningsNumbers.includes(nextInnings)
    ? inningsNumbers
    : [...inningsNumbers, nextInnings]

  const innings: InningsScore[] = []
  for (const n of allNumbers) {
    innings.push(inningsScore(n, balls, oversPerInnings, innings))
  }

  // Current innings = the innings of the most recent ball if it is still in
  // progress, otherwise the next innings number (new cycle after every 2).
  const lastBallInnings = balls.length > 0 ? balls[balls.length - 1].innings : 0
  const lastScore = innings.find((s) => s.innings === lastBallInnings)
  const currentInnings =
    lastBallInnings === 0
      ? 1
      : lastScore && !lastScore.isComplete
        ? lastBallInnings
        : lastBallInnings + 1
  const current = innings.find((s) => s.innings === currentInnings) ?? null

  return {
    innings,
    currentInnings,
    current,
  }
}
