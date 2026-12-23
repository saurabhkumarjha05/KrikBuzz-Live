import { useCallback, useRef, useState } from 'react'
import { askErrorCode, askMatch } from '../../services/ask'
import { LIVE_MATCH_ID } from '../../services/matches'

export type AskTurnStatus = 'pending' | 'done' | 'error'

export interface AskTurn {
  id: string
  question: string
  status: AskTurnStatus
  /** Backend answer text (also used for deterministic refusals). */
  answer?: string
  /** Machine error code when status === 'error'. */
  errorCode?: string | null
}

let turnSeq = 0

/** Ask the Match conversation — in-memory only for the page session.
 *  The backend owns all answering; this hook never fabricates replies. */
export function useAskMatch() {
  const [turns, setTurns] = useState<AskTurn[]>([])
  const pendingRef = useRef(false)
  const [asking, setAsking] = useState(false)

  const ask = useCallback(async (raw: string) => {
    const question = raw.trim()
    if (!question || question.length > 500 || pendingRef.current) return
    pendingRef.current = true
    setAsking(true)

    const id = `turn-${++turnSeq}`
    setTurns((prev) => [...prev, { id, question, status: 'pending' }])

    try {
      const answer = await askMatch(LIVE_MATCH_ID, question)
      setTurns((prev) =>
        prev.map((t) => (t.id === id ? { ...t, status: 'done', answer } : t)),
      )
    } catch (err) {
      setTurns((prev) =>
        prev.map((t) =>
          t.id === id ? { ...t, status: 'error', errorCode: askErrorCode(err) } : t,
        ),
      )
    } finally {
      pendingRef.current = false
      setAsking(false)
    }
  }, [])

  const retry = useCallback(
    (turnId: string) => {
      const turn = turns.find((t) => t.id === turnId)
      if (!turn || turn.status !== 'error') return
      // Re-ask the same question as a fresh turn; remove the failed one.
      setTurns((prev) => prev.filter((t) => t.id !== turnId))
      void ask(turn.question)
    },
    [ask, turns],
  )

  return { turns, asking, ask, retry }
}
