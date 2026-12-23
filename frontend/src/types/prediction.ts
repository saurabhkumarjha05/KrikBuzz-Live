// Prediction API contract — mirrors backend prediction/leaderboard modules.

export type PredictionBucket = 'ZERO_TO_FIVE' | 'SIX_TO_TEN' | 'ELEVEN_PLUS'

export type PredictionStatus = 'PENDING' | 'SETTLED' | 'VOID'

// POST /api/matches/:id/predictions → 201 { prediction }
export interface PredictionDto {
  id: string
  userId: string
  matchId: string
  /** Absolute innings number (1-based, across repeat cycles). */
  innings: number
  /** 0-based over index within the innings — matches Ball.over. */
  over: number
  bucket: PredictionBucket
  points: number
  status: PredictionStatus
  createdAt: string
}

export interface PredictionResponse {
  prediction: PredictionDto
}

// GET /api/matches/:id/leaderboard
export interface LeaderboardEntry {
  userId: string
  name: string
  points: number
  settledPredictions: number
}

export interface LeaderboardResponse {
  matchId: string
  leaderboard: LeaderboardEntry[]
}
