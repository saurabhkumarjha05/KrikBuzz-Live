import { useEffect, useRef, useState } from 'react'
import { ArrowDown, MessageSquare } from 'lucide-react'
import type { ChatMessage } from '../../../types/chat'
import { Avatar } from '../../../components/ui/Avatar'
import { Button } from '../../../components/ui/Button'
import { LoadingState } from '../../../components/common/LoadingState'
import { EmptyState } from '../../../components/common/FeedbackStates'
import type { ChatStatus } from '../useChat'

interface MessageListProps {
  messages: ChatMessage[]
  status: ChatStatus
  isOwn: (m: ChatMessage) => boolean
  hasOlder: boolean
  loadingOlder: boolean
  onLoadOlder: () => void
  onRetry: () => void
}

function timeLabel(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

const NEAR_BOTTOM_PX = 80

export function MessageList({
  messages,
  status,
  isOwn,
  hasOlder,
  loadingOlder,
  onLoadOlder,
  onRetry,
}: MessageListProps) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const endRef = useRef<HTMLDivElement>(null)
  const atBottomRef = useRef(true)
  const [showJump, setShowJump] = useState(false)
  const lastIdRef = useRef<string | null>(null)

  const scrollToBottom = (smooth = true) => {
    endRef.current?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'end' })
    atBottomRef.current = true
    setShowJump(false)
  }

  // Auto-scroll only when the reader is already near the bottom; otherwise
  // surface a jump-to-latest affordance instead of yanking the viewport.
  useEffect(() => {
    const last = messages[messages.length - 1]
    if (!last || last.id === lastIdRef.current) return
    lastIdRef.current = last.id
    if (atBottomRef.current) scrollToBottom()
    else setShowJump(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages])

  const onScroll = () => {
    const el = scrollRef.current
    if (!el) return
    atBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_PX
    if (atBottomRef.current) setShowJump(false)
  }

  if (status === 'loading') {
    return <LoadingState label="Loading fan chat…" className="py-16" />
  }
  if (status === 'error') {
    return (
      <EmptyState
        icon={MessageSquare}
        title="Chat unavailable"
        description="Could not load chat history. Check your connection and retry."
        action={
          <Button variant="secondary" size="sm" onClick={onRetry}>
            Retry
          </Button>
        }
      />
    )
  }
  if (messages.length === 0) {
    return (
      <EmptyState
        icon={MessageSquare}
        title="No messages yet"
        description="Be the first to cheer on the match — keep it friendly and on-topic."
      />
    )
  }

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div
        ref={scrollRef}
        onScroll={onScroll}
        role="log"
        aria-live="polite"
        aria-label="Match chat messages"
        className="flex-1 space-y-gutter-md overflow-y-auto overscroll-contain p-gutter-lg"
      >
        {hasOlder && (
          <div className="flex justify-center pb-1">
            <Button
              variant="secondary"
              size="sm"
              onClick={onLoadOlder}
              disabled={loadingOlder}
            >
              {loadingOlder ? 'Loading…' : 'Load earlier messages'}
            </Button>
          </div>
        )}
        {messages.map((m) => {
          const own = isOwn(m)
          return (
            <div
              key={m.id}
              className={`flex items-start gap-3 ${own ? 'flex-row-reverse' : ''}`}
            >
              <Avatar name={m.userName} size="sm" className="mt-0.5" />
              <div className={`flex max-w-[85%] flex-col gap-1 sm:max-w-xl ${own ? 'items-end' : 'items-start'}`}>
                <div className={`flex items-center gap-2 ${own ? 'flex-row-reverse' : ''}`}>
                  <span
                    className={`font-label text-label-md ${own ? 'text-primary' : 'text-on-surface'}`}
                  >
                    {m.userName}
                    {own && <span className="ml-1 text-label-sm">(you)</span>}
                  </span>
                  <span className="font-mono text-mono-sm tabular-nums text-on-surface-variant">
                    {timeLabel(m.createdAt)}
                  </span>
                </div>
                <div
                  className={`break-words rounded-2xl px-3.5 py-2.5 shadow-card ${
                    own
                      ? 'rounded-tr-md border border-primary bg-primary-container text-on-primary-container'
                      : 'rounded-tl-md border border-outline-variant bg-surface-container-lowest text-on-surface'
                  }`}
                >
                  <p className="font-body text-body-md text-pretty">{m.text}</p>
                </div>
              </div>
            </div>
          )
        })}
        <div ref={endRef} />
      </div>

      {showJump && (
        <button
          type="button"
          onClick={() => scrollToBottom()}
          className="absolute bottom-3 left-1/2 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-outline-variant bg-surface-container px-3 py-1.5 font-label text-label-sm text-on-surface shadow-elevated transition-colors hover:bg-surface-container-high focus-visible:outline-2 focus-visible:outline-primary"
        >
          <ArrowDown className="size-3.5" aria-hidden />
          New messages
        </button>
      )}
    </div>
  )
}
