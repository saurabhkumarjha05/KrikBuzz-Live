import api from '../lib/api'
import type { CommentaryDto } from '../types/match'

export interface HealthResponse {
  status: string
}

export async function getHealth(): Promise<HealthResponse> {
  const { data } = await api.get<HealthResponse>('/health')
  return data
}

export async function getRecentCommentary(matchId: string, limit = 20): Promise<CommentaryDto[]> {
  const { data } = await api.get<{ commentaries: CommentaryDto[] }>(`/matches/${matchId}/commentary`, {
    params: { limit },
  })
  return data.commentaries
}
