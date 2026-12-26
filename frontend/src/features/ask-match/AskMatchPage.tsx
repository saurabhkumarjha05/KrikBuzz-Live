import { useEffect, useState } from 'react'
import { Sparkles } from 'lucide-react'
import { useAuth } from '../../auth/AuthContext'
import { PageContainer } from '../../components/common/PageContainer'
import { PageHeader } from '../../components/common/PageHeader'
import { LiveBadge, SimulatedBadge } from '../../components/ui/Badge'
import { getMatchSummary, LIVE_MATCH_ID } from '../../services/matches'
import type { MatchSummaryResponse } from '../../types/match'
import { useAskMatch } from './useAskMatch'
import { AskConversation } from './components/AskConversation'
import { AskComposer } from './components/AskComposer'

// Suggested questions — every one maps to a deterministic backend intent
// (score, overRuns, runRate, oversProgress, matchInfo, leaderboard), so they
// never depend on the LLM provider being available.
const SUGGESTED_QUESTIONS = [
  'What is the current score?',
  'What happened in the last over?',
  'What is the current run rate?',
  'How many overs have been bowled?',
  'Which teams are playing and where?',
  'Who is leading the prediction leaderboard?',
] as const

export function AskMatchPage() {
  const { user } = useAuth()
  const { turns, ask, retry } = useAskMatch()
  const [summary, setSummary] = useState<MatchSummaryResponse | null>(null)

  // Single fetch for match context — no polling loop; the answer endpoint
  // always computes from live persisted data regardless of this header.
  useEffect(() => {
    let alive = true
    getMatchSummary(LIVE_MATCH_ID)
      .then((s) => alive && setSummary(s))
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [])

  const scoreChip = summary?.score.current
    ? `${summary.match.teamOne} ${summary.score.current.runs}/${summary.score.current.wickets} (${summary.score.current.oversDisplay} ov)`
    : null

  const askQuestion = (q: string) => {
    void ask(q)
  }

  return (
    <PageContainer>
      <PageHeader
        title="Ask the Match"
        subtitle="AI cricket analyst grounded in live ball-by-ball match data — answers only from recorded events, never predictions."
        actions={
          <div className="flex items-center gap-gutter-sm">
            {scoreChip && (
              <span className="rounded-full border border-outline-variant bg-surface-container px-3 py-1 font-mono text-mono-sm tabular-nums text-primary">
                {scoreChip}
              </span>
            )}
            {summary?.match.status === 'LIVE' && <LiveBadge />}
            <SimulatedBadge />
          </div>
        }
      />

      {/* Assistant identity + suggestions */}
      <section className="flex flex-col gap-gutter-md">
        <div className="flex items-center gap-3">
          <span className="flex size-11 items-center justify-center rounded-xl border border-tertiary bg-tertiary-container text-tertiary shadow-card">
            <Sparkles className="size-6" aria-hidden />
          </span>
          <div>
            <h2 className="font-headline text-headline-md text-on-surface">Krikbuzz Match AI</h2>
            <p className="font-body text-body-sm text-on-surface-variant">
              {summary
                ? `Grounded in ${summary.match.teamOne} vs ${summary.match.teamTwo} telemetry.`
                : 'Grounded in live match telemetry.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2" aria-label="Suggested questions">
          <span className="mr-1 font-label text-label-sm uppercase text-on-surface-variant">
            Suggested:
          </span>
          {SUGGESTED_QUESTIONS.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => askQuestion(q)}
              className="rounded-full border border-outline-variant bg-surface-container px-3 py-1.5 font-label text-label-md text-on-surface shadow-card transition-all duration-150 hover:-translate-y-0.5 hover:border-tertiary hover:shadow-lift focus-visible:outline-2 focus-visible:outline-primary"
            >
              {q}
            </button>
          ))}
        </div>
      </section>

      {/* Conversation */}
      <section className="flex flex-col overflow-hidden rounded-xl border border-outline-variant bg-surface-container shadow-card">
        <AskConversation turns={turns} userName={user?.name} onRetry={(id) => void retry(id)} />
        <AskComposer asking={turns.some((t) => t.status === 'pending')} onAsk={askQuestion} />
      </section>
    </PageContainer>
  )
}
