import api from '../lib/api'
import type { ProviderMatchDto, ProviderMatchListItem } from '../types/provider'

interface ProviderMatchesResponse {
  matches: ProviderMatchListItem[]
}

interface ProviderMatchResponse {
  match: ProviderMatchListItem
}

/** Real matches ingested from the CricketData provider (scorecard-level). */
export async function getProviderMatches(): Promise<ProviderMatchListItem[]> {
  const { data } = await api.get<ProviderMatchesResponse>('/provider/matches')
  return data.matches
}

export async function getProviderMatch(providerId: string): Promise<ProviderMatchDto> {
  const { data } = await api.get<ProviderMatchResponse>(
    `/provider/matches/${encodeURIComponent(providerId)}`,
  )
  return data.match
}
