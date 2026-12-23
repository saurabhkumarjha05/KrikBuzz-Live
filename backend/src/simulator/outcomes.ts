// Weighted random delivery-outcome generator for the ball simulator.
// Every generated outcome maps fully onto a persisted Ball record — nothing
// is invented or silently discarded.

import { DeliveryKind } from '../generated/prisma/enums.js'

export interface DeliveryOutcome {
  deliveryKind: DeliveryKind
  runs: number // runs off the bat
  extras: number // extra runs (wide/no-ball penalty + byes/leg-byes)
  wickets: number
}

interface OutcomeRule {
  kind: DeliveryKind
  weight: number
  batRuns: Array<[number, number]> // [runs, weight]
  extraBase: number // guaranteed extra runs for this kind (wide/no-ball = 1)
  extraRuns?: Array<[number, number]>
}

const RULES: OutcomeRule[] = [
  {
    kind: DeliveryKind.NORMAL,
    weight: 0.76,
    batRuns: [
      [0, 0.38],
      [1, 0.28],
      [2, 0.14],
      [3, 0.03],
      [4, 0.12],
      [6, 0.05],
    ],
    extraBase: 0,
  },
  {
    kind: DeliveryKind.WIDE,
    weight: 0.07,
    batRuns: [
      [0, 0.85],
      [1, 0.08],
      [2, 0.04],
      [4, 0.03],
    ],
    extraBase: 1, // penalty wide
    extraRuns: [
      [0, 0.9],
      [1, 0.07],
      [2, 0.03],
    ],
  },
  {
    kind: DeliveryKind.NO_BALL,
    weight: 0.05,
    batRuns: [
      [0, 0.3],
      [1, 0.3],
      [2, 0.16],
      [3, 0.04],
      [4, 0.14],
      [6, 0.06],
    ],
    extraBase: 1, // penalty no-ball
    extraRuns: [
      [0, 0.92],
      [1, 0.06],
      [2, 0.02],
    ],
  },
  {
    kind: DeliveryKind.BYE,
    weight: 0.05,
    batRuns: [[0, 1]],
    extraBase: 0,
    extraRuns: [
      [1, 0.55],
      [2, 0.3],
      [3, 0.12],
      [4, 0.03],
    ],
  },
  {
    kind: DeliveryKind.LEG_BYE,
    weight: 0.07,
    batRuns: [[0, 1]],
    extraBase: 0,
    extraRuns: [
      [1, 0.5],
      [2, 0.32],
      [3, 0.13],
      [4, 0.05],
    ],
  },
]

const WICKET_PROBABILITY = 0.05

function pickWeighted<T extends { weight: number }>(
  items: T[],
  rng: () => number,
): T {
  const roll = rng()
  let cumulative = 0
  for (const item of items) {
    cumulative += item.weight
    if (roll <= cumulative) return item
  }
  return items[items.length - 1]
}

function pickRuns(
  options: Array<[number, number]>,
  rng: () => number,
): number {
  const total = options.reduce((s, [, w]) => s + w, 0)
  let roll = rng() * total
  for (const [runs, weight] of options) {
    roll -= weight
    if (roll <= 0) return runs
  }
  return options[options.length - 1][0]
}

export function generateDelivery(rng: () => number = Math.random): DeliveryOutcome {
  const rule = pickWeighted(RULES, rng)
  const runs = pickRuns(rule.batRuns, rng)
  const extraBonus = rule.extraRuns ? pickRuns(rule.extraRuns, rng) : 0
  const wickets = rng() < WICKET_PROBABILITY ? 1 : 0

  return {
    deliveryKind: rule.kind,
    runs,
    extras: rule.extraBase + extraBonus,
    wickets,
  }
}

/** Rotation pools — realistic but generic squad names for the demo match. */
export const BATSMEN = [
  'R. Sharma', 'V. Kohli', 'S. Gill', 'S. Iyer', 'H. Pandya',
  'R. Jadeja', 'K. Rahane', 'S. Surya', 'I. Kishan', 'A. Patel', 'N. Hooda',
] as const

export const BOWLERS = [
  'P. Cummins', 'M. Starc', 'A. Zampa', 'A. Carey', 'G. Maxwell',
  'M. Marsh', 'T. Head', 'D. Head', 'N. Ellis', 'J. Angles', 'M. Neser',
] as const
