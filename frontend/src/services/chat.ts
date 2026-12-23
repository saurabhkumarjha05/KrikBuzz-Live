import api from '../lib/api'
import type { ChatHistoryResponse, ChatMessage } from '../types/chat'

interface ChatMessageResponse {
  message: ChatMessage
}

/** Chronological approved-message history. `before` is a createdAt cursor —
 *  pass the oldest loaded message's createdAt to page backwards. */
export async function getChatHistory(
  matchId: string,
  opts: { before?: string; limit?: number } = {},
): Promise<ChatMessage[]> {
  const { data } = await api.get<ChatHistoryResponse>(`/matches/${matchId}/chat`, {
    params: { limit: opts.limit ?? 50, ...(opts.before ? { before: opts.before } : {}) },
  })
  return data.messages
}

export async function sendChatMessage(matchId: string, text: string): Promise<ChatMessage> {
  const { data } = await api.post<ChatMessageResponse>(`/matches/${matchId}/chat`, { text })
  return data.message
}

/** Extract the backend's `{error:{code}}` from an Axios failure, if present. */
export function chatErrorCode(err: unknown): string | null {
  const code = (err as { response?: { data?: { error?: { code?: string } } } })?.response?.data
    ?.error?.code
  return typeof code === 'string' ? code : null
}
