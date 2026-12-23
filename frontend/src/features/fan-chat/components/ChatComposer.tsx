import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Send, ShieldAlert, Hourglass, LogIn } from 'lucide-react'
import { Button } from '../../../components/ui/Button'
import { Input } from '../../../components/ui/Input'
import type { ChatSendError } from '../useChat'

const MAX_LEN = 500

interface ChatComposerProps {
  /** Whether the current user may send (authenticated FAN). */
  canSend: boolean
  /** Why sending is unavailable, for guests/non-FANs. */
  blockedReason?: 'guest' | 'role' | null
  sending: boolean
  sendError: ChatSendError | null
  onSend: (text: string) => void
  onClearError: () => void
}

function errorBanner(sendError: ChatSendError) {
  const isWarn = sendError.code === 'RATE_LIMITED'
  const Icon = isWarn ? Hourglass : ShieldAlert
  return (
    <div
      role="alert"
      className={`mx-gutter-md mb-2 flex items-center gap-2.5 rounded-md border px-3.5 py-2.5 ${
        isWarn
          ? 'border-warning bg-warning-container text-on-warning-container'
          : 'border-error bg-error-container text-on-error-container'
      }`}
    >
      <Icon className="size-4.5 shrink-0" aria-hidden />
      <p className="font-body text-body-sm">{sendError.message}</p>
    </div>
  )
}

export function ChatComposer({
  canSend,
  blockedReason,
  sending,
  sendError,
  onSend,
  onClearError,
}: ChatComposerProps) {
  const [text, setText] = useState('')
  const navigate = useNavigate()

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const trimmed = text.trim()
    if (!trimmed || sending || !canSend) return
    onClearError()
    onSend(trimmed)
    setText('')
  }

  if (blockedReason === 'guest') {
    return (
      <div className="flex items-center justify-between gap-gutter-sm border-t border-outline-variant bg-surface-container-low px-gutter-md py-3">
        <p className="font-body text-body-sm text-on-surface-variant">
          Sign in to join the fan chat.
        </p>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => navigate('/login?tab=login', { state: { from: { pathname: '/chat' } } })}
        >
          <LogIn className="size-4" aria-hidden />
          Sign In
        </Button>
      </div>
    )
  }
  if (blockedReason === 'role') {
    return (
      <div className="border-t border-outline-variant bg-surface-container-low px-gutter-md py-3">
        <p className="font-body text-body-sm text-on-surface-variant">
          Fan chat is for FAN accounts — you can read along live.
        </p>
      </div>
    )
  }

  return (
    <div className="border-t border-outline-variant bg-surface-container-low">
      {sendError && errorBanner(sendError)}
      <form onSubmit={submit} className="flex items-center gap-gutter-sm p-gutter-md">
        <Input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onFocus={onClearError}
          placeholder="Share your reaction to the match…"
          aria-label="Chat message"
          maxLength={MAX_LEN}
          disabled={sending}
          className="flex-1"
          trailing={
            <span className="font-mono text-mono-sm tabular-nums text-on-surface-variant">
              {text.length}/{MAX_LEN}
            </span>
          }
        />
        <Button type="submit" disabled={sending || text.trim().length === 0}>
          <Send className="size-4" aria-hidden />
          {sending ? 'Sending…' : 'Send'}
        </Button>
      </form>
    </div>
  )
}
