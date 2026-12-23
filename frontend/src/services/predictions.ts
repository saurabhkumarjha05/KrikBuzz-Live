import api from '../lib/api'
import type {
  LeaderboardEntry,
  LeaderboardResponse,
  PredictionBucket,
  PredictionDto,
  PredictionResponse,
} from '../types/prediction'

/** Authenticated prediction submission. Backend is the final authority. */
export async function submitPrediction(input: {
  matchId: string
  innings: number
  over: number
  bucket: PredictionBucket
}): Promise<PredictionDto> {
  const { data } = await api.post<PredictionResponse>(
    `/matches/${input.matchId}/predictions`,
    { innings: input.innings, over: input.over, bucket: input.bucket },
  )
  return data.prediction
}

export async function getLeaderboard(matchId: string): Promise<LeaderboardEntry[]> {
  const { data } = await api.get<LeaderboardResponse>(`/matches/${matchId}/leaderboard`)
  return data.leaderboard
}
