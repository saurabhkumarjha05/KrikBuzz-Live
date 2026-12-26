import { useEffect, useRef } from 'react'
import { Sparkles, Info, AlertTriangle, RotateCcw } from 'lucide-react'
import { Avatar } from '../../../components/ui/Avatar'
import { Button } from '../../../components/ui/Button'
import { SpeakButton } from './SpeakButton'
import type { AskTurn } from '../useAskMatch'

// Exact refusal strings exported by the backend askService — used only to
// pick the visual treatment; the text itself is always rendered verbatim.
const REFUSAL_TEXTS = new Set([
  "I can't answer that reliably from the available match data.",
  "I can't predict future outcomes or winners — I can only report what has already happened in this match.",
])

interface AskConversationProps {
  turns: AskTurn[]
  userName?: string
  onRetry: (turnId: string) => void
}

function errorMessage(code: string | null | undefined): string {
  switch (code) {
    case 'RATE_LIMITED':
      return 'Too many questions — please wait a minute and try again.'
    case 'ASK_UNAVAILABLE':
      return 'The match assistant is temporarily unavailable. Try again shortly.'
    case 'MATCH_NOT_FOUND':
      return 'This match could not be found.'
    case 'VALIDATION_ERROR':
      return 'Please enter a question (up to 500 characters).'
    default:
      return 'Something went wrong — check your connection and try again.'
  }
}

export function AskConversation({ turns, userName, onRetry }: AskConversationProps) {
  const endRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [turns.length])

  return (
    <div className="flex flex-col gap-gutter-lg p-gutter-lg">
      {turns.length === 0 && (
        <div className="flex flex-col items-center gap-2 py-gutter-lg text-center">
          <Sparkles className="size-8 text-tertiary" aria-hidden />
          <p className="max-w-sm font-body text-body-md text-on-surface-variant">
            Ask anything about the live match — scores, overs, run rate, players and
            the prediction leaderboard. Answers come only from recorded match data.
          </p>
        </div>
      )}

      {turns.map((t) => (
        <div key={t.id} className="contents">
          {/* User question */}
          <div className="flex items-start justify-end gap-3">
            <div className="max-w-xl rounded-2xl rounded-tr-md border border-primary bg-primary-container px-4 py-3 shadow-card">
              <p className="font-body text-body-md text-on-primary-container">{t.question}</p>
            </div>
            <Avatar name={userName ?? 'You'} size="sm" className="mt-0.5" />
          </div>

          {/* AI response */}
          {t.status === 'pending' ? (
            <div className="flex items-start gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-tertiary bg-tertiary-container text-tertiary">
                <Sparkles className="size-5" aria-hidden />
              </span>
              <div className="flex items-center gap-3 rounded-2xl rounded-tl-md border border-outline-variant bg-surface-container-lowest px-4 py-3 shadow-card">
                <span className="font-body text-body-sm text-on-surface-variant">
                  Analyzing match data…
                </span>
                <span className="flex items-center gap-1" aria-hidden>
                  <span className="size-1.5 animate-pulse rounded-full bg-tertiary" />
                  <span className="size-1.5 animate-pulse rounded-full bg-tertiary opacity-60 [animation-delay:150ms]" />
                  <span className="size-1.5 animate-pulse rounded-full bg-tertiary opacity-30 [animation-delay:300ms]" />
                </span>
              </div>
            </div>
          ) : t.status === 'error' ? (
            <div className="flex items-start gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-error bg-error-container text-on-error-container">
                <AlertTriangle className="size-5" aria-hidden />
              </span>
              <div className="flex max-w-2xl flex-col gap-2 rounded-2xl rounded-tl-md border border-error bg-error-container p-gutter-md shadow-card">
                <span className="font-label text-label-sm uppercase text-on-error-container">
                  Assistant unavailable
                </span>
                <p className="font-body text-body-md text-on-error-container">
                  {errorMessage(t.errorCode)}
                </p>
                <div>
                  <Button variant="secondary" size="sm" onClick={() => onRetry(t.id)}>
                    <RotateCcw className="size-4" aria-hidden />
                    Retry
                  </Button>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex items-start gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-tertiary bg-tertiary-container text-tertiary">
                {t.answer && REFUSAL_TEXTS.has(t.answer) ? (
                  <Info className="size-5" aria-hidden />
                ) : (
                  <Sparkles className="size-5" aria-hidden />
                )}
              </span>
              <div
                className={`max-w-2xl rounded-2xl rounded-tl-md border p-gutter-md shadow-card ${
                  t.answer && REFUSAL_TEXTS.has(t.answer)
                    ? 'border-warning bg-warning-container'
                    : 'border-outline-variant bg-surface-container-low'
                }`}
              >
                <span
                  className={`font-label text-label-sm uppercase ${
                    t.answer && REFUSAL_TEXTS.has(t.answer)
                      ? 'text-on-warning-container'
                      : 'text-tertiary'
                  }`}
                >
                  {t.answer && REFUSAL_TEXTS.has(t.answer)
                    ? 'Unsupported question'
                    : 'Krikbuzz Match AI'}
                </span>
                <div className="flex items-start justify-between gap-2">
                  <p
                    className={`font-body text-body-md text-pretty ${
                      t.answer && REFUSAL_TEXTS.has(t.answer)
                        ? 'text-on-warning-container'
                        : 'text-on-surface'
                    }`}
                  >
                    {t.answer}
                  </p>
                  {t.answer && !REFUSAL_TEXTS.has(t.answer) && (
                    <SpeakButton text={t.answer} />
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      ))}

      <div ref={endRef} />
    </div>
  )
}
