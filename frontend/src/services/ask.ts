import api from '../lib/api'
import type { AskResponse } from '../types/ask'

export async function askMatch(matchId: string, question: string): Promise<string> {
  const { data } = await api.post<AskResponse>(`/matches/${matchId}/ask`, { question })
  return data.answer
}

/** Extract the backend's `{error:{code}}` from an Axios failure, if present. */
export function askErrorCode(err: unknown): string | null {
  const code = (err as { response?: { data?: { error?: { code?: string } } } })?.response?.data
    ?.error?.code
  return typeof code === 'string' ? code : null
}
