// Leaderboard — aggregates SETTLED predictions only.
// Tie-break (documented): points DESC → settled prediction count DESC →
// display name ASC (case-insensitive) → userId ASC. Fully deterministic.

import { prisma } from '../../config/database.js'
import { PredictionStatus } from '../../generated/prisma/enums.js'

export interface LeaderboardEntry {
  userId: string
  name: string
  points: number
  settledPredictions: number
}

export async function getLeaderboard(matchId: string): Promise<LeaderboardEntry[]> {
  const grouped = await prisma.prediction.groupBy({
    by: ['userId'],
    where: { matchId, status: PredictionStatus.SETTLED },
    _sum: { points: true },
    _count: { _all: true },
  })

  if (grouped.length === 0) return []

  const users = await prisma.user.findMany({
    where: { id: { in: grouped.map((g) => g.userId) } },
    select: { id: true, name: true },
  })
  const nameById = new Map(users.map((u) => [u.id, u.name]))

  return grouped
    .map((g) => ({
      userId: g.userId,
      name: nameById.get(g.userId) ?? 'Fan',
      points: g._sum.points ?? 0,
      settledPredictions: g._count._all,
    }))
    .sort((a, b) => {
      if (b.points !== a.points) return b.points - a.points
      if (b.settledPredictions !== a.settledPredictions) {
        return b.settledPredictions - a.settledPredictions
      }
      const nameCmp = a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
      if (nameCmp !== 0) return nameCmp
      return a.userId.localeCompare(b.userId)
    })
}
