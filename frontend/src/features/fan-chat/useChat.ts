import { useCallback, useEffect, useRef, useState } from 'react'
import { getMatchWsUrl, LIVE_MATCH_ID } from '../../services/matches'
import { chatErrorCode, getChatHistory, sendChatMessage } from '../../services/chat'
import type { ChatMessage } from '../../types/chat'

export type ChatStatus = 'loading' | 'ready' | 'error'
export type ChatConnState = 'connecting' | 'connected' | 'reconnecting' | 'disconnected'

export interface ChatSendError {
  code: string | null
  message: string
}

const PAGE_SIZE = 50
const MAX_MESSAGES = 500
// Chat needs no ball replay — claim a seq beyond any real ball so the server
// skips replay entirely; chat events are broadcast independently of seq.
const SKIP_BALL_REPLAY_SINCE = 2_000_000_000
const BACKOFF_BASE_MS = 800
const BACKOFF_MAX_MS = 15_000

interface WsChatEvent {
  type: 'chat'
  message: ChatMessage
}

function byCreatedAt(a: ChatMessage, b: ChatMessage): number {
  const d = Date.parse(a.createdAt) - Date.parse(b.createdAt)
  return d !== 0 ? d : a.id.localeCompare(b.id)
}

/** Fan chat: REST history + live WS chat events.
 *  - History is NOT replayed over WS → every (re)connect refetches the latest
 *    page and merges by message id, closing both the REST→WS gap and any
 *    messages missed while disconnected.
 *  - WS ball events are ignored (seq replay is skipped server-side). */
export function useChat(userName: string | undefined) {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [status, setStatus] = useState<ChatStatus>('loading')
  const [conn, setConn] = useState<ChatConnState>('connecting')
  const [olderExhausted, setOlderExhausted] = useState(false)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState<ChatSendError | null>(null)

  const idsRef = useRef<Set<string>>(new Set())
  const messagesRef = useRef<ChatMessage[]>([])
  useEffect(() => {
    messagesRef.current = messages
  }, [messages])

  const mergeMessages = useCallback((incoming: ChatMessage[]) => {
    const fresh = incoming.filter((m) => !idsRef.current.has(m.id))
    if (fresh.length === 0) return
    for (const m of fresh) idsRef.current.add(m.id)
    setMessages((prev) => {
      const next = [...prev, ...fresh].sort(byCreatedAt)
      return next.length > MAX_MESSAGES ? next.slice(next.length - MAX_MESSAGES) : next
    })
  }, [])

  /** Fetch the latest page and merge — recovers anything missed while the
   *  socket was down and closes the initial REST→WS gap. */
  const resyncLatest = useCallback(async () => {
    try {
      const latest = await getChatHistory(LIVE_MATCH_ID, { limit: PAGE_SIZE })
      mergeMessages(latest)
      setStatus('ready')
    } catch {
      setStatus('error')
    }
  }, [mergeMessages])

  useEffect(() => {
    let alive = true
    let attempt = 0
    let gen = 0
    let ws: WebSocket | null = null
    let retryTimer: ReturnType<typeof setTimeout> | null = null

    const connect = () => {
      if (!alive) return
      const myGen = ++gen
      setConn((c) => (c === 'connected' ? 'reconnecting' : c))

      const socket = new WebSocket(getMatchWsUrl(LIVE_MATCH_ID, SKIP_BALL_REPLAY_SINCE))
      ws = socket

      socket.onopen = () => {
        if (!alive || myGen !== gen) return
        attempt = 0
        setConn('connected')
        void resyncLatest()
      }
      socket.onmessage = (ev) => {
        if (!alive || myGen !== gen) return
        try {
          const data = JSON.parse(String(ev.data)) as WsChatEvent & { type: string }
          if (data.type === 'chat' && data.message?.id) mergeMessages([data.message])
        } catch {
          /* ignore malformed frames */
        }
      }
      socket.onclose = () => {
        if (!alive || myGen !== gen) return
        ws = null
        setConn('reconnecting')
        attempt += 1
        const delay = Math.min(BACKOFF_BASE_MS * 2 ** (attempt - 1), BACKOFF_MAX_MS)
        retryTimer = setTimeout(connect, delay + delay * 0.25 * Math.random())
      }
      socket.onerror = () => {
        try {
          socket.close()
        } catch {
          /* already closed */
        }
      }
    }

    const kickoff = setTimeout(() => {
      void resyncLatest()
      connect()
    }, 0)

    return () => {
      alive = false
      gen++
      if (retryTimer) clearTimeout(retryTimer)
      clearTimeout(kickoff)
      if (ws) {
        ws.onopen = ws.onmessage = ws.onclose = ws.onerror = null
        try {
          ws.close()
        } catch {
          /* already closed */
        }
      }
    }
  }, [mergeMessages, resyncLatest])

  const loadOlder = useCallback(async () => {
    const oldest = messagesRef.current[0]
    if (!oldest || loadingOlder) return
    setLoadingOlder(true)
    try {
      const page = await getChatHistory(LIVE_MATCH_ID, {
        before: oldest.createdAt,
        limit: PAGE_SIZE,
      })
      if (page.length < PAGE_SIZE) setOlderExhausted(true)
      const known = idsRef.current
      const fresh = page.filter((m) => !known.has(m.id))
      for (const m of fresh) known.add(m.id)
      if (fresh.length > 0) {
        setMessages((cur) => {
          const next = [...fresh, ...cur].sort(byCreatedAt)
          return next.length > MAX_MESSAGES ? next.slice(0, MAX_MESSAGES) : next
        })
      }
    } catch {
      /* keep current history */
    } finally {
      setLoadingOlder(false)
    }
  }, [loadingOlder])

  const send = useCallback(
    async (text: string) => {
      const trimmed = text.trim()
      if (!trimmed || sending) return
      setSending(true)
      setSendError(null)
      try {
        await sendChatMessage(LIVE_MATCH_ID, trimmed)
        // The WS broadcast (or next resync) delivers the persisted message —
        // the POST response is intentionally not appended optimistically.
      } catch (err) {
        const code = chatErrorCode(err)
        setSendError({
          code,
          message:
            code === 'MODERATION_REJECTED'
              ? 'Message rejected by moderation — keep chat focused on the match.'
              : code === 'RATE_LIMITED'
                ? 'Too many messages — slow down and try again.'
                : code === 'MODERATION_UNAVAILABLE'
                  ? 'Chat moderation is temporarily unavailable — try again shortly.'
                  : 'Message could not be sent. Check your connection and try again.',
        })
      } finally {
        setSending(false)
      }
    },
    [sending],
  )

  const isOwn = useCallback(
    (m: ChatMessage) => userName !== undefined && m.userName === userName,
    [userName],
  )

  // Older pages may exist while we hold a full page and haven't hit the start.
  const hasOlder = !olderExhausted && messages.length >= PAGE_SIZE

  return {
    messages,
    status,
    conn,
    hasOlder,
    loadingOlder,
    sending,
    sendError,
    send,
    loadOlder,
    reload: resyncLatest,
    isOwn,
    clearSendError: () => setSendError(null),
  }
}
