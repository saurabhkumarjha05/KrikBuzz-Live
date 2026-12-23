// Client-side cricket stats derived strictly from persisted ball records.
// Mirrors backend scoring conventions: `runs` = runs off the bat,
// `extras` = wides/no-ball/bbye/leg-bye runs, legal deliveries exclude
// WIDE and NO_BALL (see backend scoring engine).

import type { BallDto, DeliveryKind } from '../types/match'

const LEGAL_KINDS = new Set<DeliveryKind>(['NORMAL', 'BYE', 'LEG_BYE'])

export interface BattingFigure {
  name: string
  runs: number
  /** Deliveries faced — wides don't count, no-balls do. */
  balls: number
  fours: number
  sixes: number
  strikeRate: number
  dismissed: boolean
  /** Name of the bowler who took the wicket, when known. */
  dismissedBy: string | null
}

export interface BowlingFigure {
  name: string
  legalBalls: number
  oversDisplay: string
  runs: number
  wickets: number
  economy: number
  maidens: number
}

export interface Partnership {
  runs: number
  balls: number
}

function isLegal(kind: DeliveryKind): boolean {
  return LEGAL_KINDS.has(kind)
}

/** Balls faced by a batter: every delivery except wides. */
function facedBy(ball: BallDto): boolean {
  return ball.deliveryKind !== 'WIDE'
}

/**
 * Batting card for one innings. `isStriker` marks the batter on the most
 * recent delivery; dismissed batters carry the bowler who broke the stand.
 */
export function battingFigures(balls: BallDto[], innings: number): BattingFigure[] {
  const inInnings = balls.filter((b) => b.innings === innings)
  if (inInnings.length === 0) return []

  const order: string[] = []
  const agg = new Map<
    string,
    { runs: number; balls: number; fours: number; sixes: number; out: boolean; outBy: string | null }
  >()

  for (const b of inInnings) {
    if (!agg.has(b.batter)) {
      agg.set(b.batter, { runs: 0, balls: 0, fours: 0, sixes: 0, out: false, outBy: null })
      order.push(b.batter)
    }
    const a = agg.get(b.batter)!
    a.runs += b.runs
    if (facedBy(b)) a.balls += 1
    if (b.runs === 4) a.fours += 1
    if (b.runs === 6) a.sixes += 1
    if (b.wickets > 0) {
      a.out = true
      a.outBy = b.bowler
    }
  }

  return order.map((name) => {
    const a = agg.get(name)!
    return {
      name,
      runs: a.runs,
      balls: a.balls,
      fours: a.fours,
      sixes: a.sixes,
      strikeRate: a.balls > 0 ? (a.runs * 100) / a.balls : 0,
      dismissed: a.out,
      dismissedBy: a.outBy,
    }
  })
}

/**
 * Bowling figures for one innings, grouped by bowler. Maidens count only
 * completed overs (6 legal deliveries bowled by anyone in that over) where
 * the bowler conceded zero runs.
 */
export function bowlingFigures(balls: BallDto[], innings: number): BowlingFigure[] {
  const inInnings = balls.filter((b) => b.innings === innings)
  if (inInnings.length === 0) return []

  // Legal deliveries per over index (all bowlers) — for maiden detection.
  const legalPerOver = new Map<number, number>()
  for (const b of inInnings) {
    if (isLegal(b.deliveryKind)) {
      legalPerOver.set(b.over, (legalPerOver.get(b.over) ?? 0) + 1)
    }
  }

  const order: string[] = []
  const agg = new Map<
    string,
    { legal: number; runs: number; wickets: number; overRuns: Map<number, number> }
  >()

  for (const b of inInnings) {
    if (!agg.has(b.bowler)) {
      agg.set(b.bowler, { legal: 0, runs: 0, wickets: 0, overRuns: new Map() })
      order.push(b.bowler)
    }
    const a = agg.get(b.bowler)!
    a.runs += b.runs + b.extras
    a.wickets += b.wickets
    if (isLegal(b.deliveryKind)) {
      a.legal += 1
      a.overRuns.set(b.over, (a.overRuns.get(b.over) ?? 0) + b.runs + b.extras)
    }
  }

  return order.map((name) => {
    const a = agg.get(name)!
    const maidens = [...a.overRuns.entries()].filter(
      ([over, runs]) => runs === 0 && (legalPerOver.get(over) ?? 0) >= 6,
    ).length
    return {
      name,
      legalBalls: a.legal,
      oversDisplay: `${Math.floor(a.legal / 6)}.${a.legal % 6}`,
      runs: a.runs,
      wickets: a.wickets,
      economy: a.legal > 0 ? (a.runs * 6) / a.legal : 0,
      maidens,
    }
  })
}

/** Runs and deliveries since the last wicket in the innings. */
export function currentPartnership(balls: BallDto[], innings: number): Partnership {
  const inInnings = balls.filter((b) => b.innings === innings)
  let start = 0
  for (let i = inInnings.length - 1; i >= 0; i--) {
    if ((inInnings[i]?.wickets ?? 0) > 0) {
      start = i + 1
      break
    }
  }
  const stand = inInnings.slice(start)
  return {
    runs: stand.reduce((s, b) => s + b.runs + b.extras, 0),
    balls: stand.filter((b) => b.deliveryKind !== 'WIDE').length,
  }
}

