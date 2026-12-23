/** Chat message DTO — mirrors backend ChatMessageDto (REST) and the WS
 *  `chat` event payload. `moderationStatus` only exists on REST rows. */
export interface ChatMessage {
  id: string
  matchId: string
  userName: string
  text: string
  moderationStatus?: string
  createdAt: string
}

export interface ChatHistoryResponse {
  messages: ChatMessage[]
}
