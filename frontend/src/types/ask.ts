/** POST /api/matches/:id/ask → { answer } — plain-text reply grounded in
 *  persisted match data. Refusals arrive as normal 200 answers. */
export interface AskResponse {
  answer: string
}
