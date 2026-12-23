import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AxiosError } from 'axios'
import { CheckCircle2, Lock, LockOpen, LogIn, Timer } from 'lucide-react'
import type { BallDto, MatchSummaryResponse } from '../../../types/match'
import type { PredictionBucket, PredictionDto } from '../../../types/prediction'
import {
  BUCKETS,
  POINTS_RULES,
  bucketLabel,
  nextPredictionWindow,
  overDisplayName,
} from '../../../utils/prediction'
import { inningsInCycle, ordinal } from '../../../utils/match'
import { submitPrediction } from '../../../services/predictions'
import { LIVE_MATCH_ID } from '../../../services/matches'
import { Button } from '../../../components/ui/Button'

interface PredictionWindowCardProps {
  summary: MatchSummaryResponse
  /** Retained ball tail — must cover the current innings. */
  balls: BallDto[]
  isAuthed: boolean
}

type WindowOutcome =
  | { kind: 'submitted'; prediction: PredictionDto }
  | { kind: 'duplicate' }
  | { kind: 'error'; message: string }

/**
 * Active-window prediction card. All window state is keyed by
 * `${innings}:${over}` so a new over automatically resets selection and
 * submission state — a prediction can never leak into the next window.
 */
export function PredictionWindowCard({ summary, balls, isAuthed }: PredictionWindowCardProps) {
  const window = useMemo(() => nextPredictionWindow(summary, balls), [summary, balls])
  const windowKey = window ? `${window.innings}:${window.over}` : null

  const [selection, setSelection] = useState<{ key: string; bucket: PredictionBucket } | null>(null)
  const [outcome, setOutcome] = useState<{ key: string; value: WindowOutcome } | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const selected = selection && selection.key === windowKey ? selection.bucket : null
  const currentOutcome =
    outcome && outcome.key === windowKey ? outcome.value : null
  const locked =
    currentOutcome?.kind === 'submitted' || currentOutcome?.kind === 'duplicate'

  const { match, score } = summary
  const current = score.current

  async function handleSubmit() {
    if (!window || !selected || submitting) return
    setSubmitting(true)
    try {
      const prediction = await submitPrediction({
        matchId: LIVE_MATCH_ID,
        innings: window.innings,
        over: window.over,
        bucket: selected,
      })
      setOutcome({ key: windowKey!, value: { kind: 'submitted', prediction } })
    } catch (err) {
      const apiError =
        err instanceof AxiosError
          ? (err.response?.data as { error?: { code?: string; message?: string } } | undefined)
              ?.error
          : undefined
      if (apiError?.code === 'DUPLICATE_PREDICTION') {
        setOutcome({ key: windowKey!, value: { kind: 'duplicate' } })
      } else if (apiError?.code === 'OVER_LOCKED' || apiError?.code === 'INNINGS_COMPLETE') {
        // The window already advanced — drop local state; the derived
        // window recomputes from fresh ball data on the next render/tick.
        setOutcome(null)
        setSelection(null)
      } else {
        setOutcome({
          key: windowKey!,
          value: {
            kind: 'error',
            message: apiError?.message ?? 'Prediction failed. Please try again.',
          },
        })
      }
    } finally {
      setSubmitting(false)
    }
  }

  if (!window) {
    return (
      <article className="rounded-xl border border-outline-variant bg-surface-container p-gutter-lg shadow-card lg:col-span-7">
        <h2 className="font-headline text-headline-md text-on-surface">Next-Over Prediction</h2>
        <p className="mt-2 font-body text-body-md text-on-surface-variant">
          {match.status === 'COMPLETED' || match.status === 'ABANDONED'
            ? 'This match has finished — predictions are closed.'
            : 'The prediction window opens when the next over is about to begin.'}
        </p>
      </article>
    )
  }

  const overName = overDisplayName(window.over)
  const inningsName = `${ordinal(inningsInCycle(window.innings))} innings`
  const submitted = currentOutcome?.kind === 'submitted' ? currentOutcome.prediction : null

  return (
    <article className="flex flex-col gap-gutter-lg rounded-xl border border-outline-variant bg-surface-container p-gutter-lg shadow-card lg:col-span-7">
      <header className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <div>
          <span className="font-label text-label-sm uppercase tracking-wider text-primary">
            Active Window
          </span>
          <h2 className="mt-0.5 font-headline text-headline-md text-on-surface">
            {overName} Runs Prediction
          </h2>
        </div>
        <div
          className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 ${
            locked
              ? 'border-success bg-success-container text-on-success-container'
              : 'border-warning bg-warning-container text-on-warning-container'
          }`}
        >
          {locked ? (
            <Lock className="size-4" aria-hidden />
          ) : (
            <Timer className="size-4" aria-hidden />
          )}
          <span className="font-mono text-mono-md font-bold tabular-nums">
            {locked ? `Locked for ${overName}` : `Open for ${overName}`}
          </span>
        </div>
      </header>

      <p className="font-body text-body-md text-on-surface-variant">
        {current
          ? `${current.battingTeam === 'teamOne' ? match.teamOne : match.teamTwo} ${current.runs}/${current.wickets} (${current.oversDisplay} ov) • `
          : ''}
        Pick the run bracket for {overName} of the {inningsName}.
      </p>

      {locked ? (
        <div className="flex flex-col gap-2 rounded-md border border-outline-variant bg-surface-container-low p-gutter-md">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="size-5 text-primary" aria-hidden />
            <p className="font-body text-body-md text-on-surface">
              {submitted
                ? `Prediction locked: ${bucketLabel(submitted.bucket)} runs for ${overName}.`
                : `You already have a prediction for ${overName}.`}
            </p>
          </div>
          <p className="font-body text-body-sm text-on-surface-variant">
            {POINTS_RULES}. Results are awarded after the over is settled.
          </p>
        </div>
      ) : !isAuthed ? (
        <div className="flex flex-col items-start gap-3 rounded-md border border-outline-variant bg-surface-container-low p-gutter-md">
          <p className="font-body text-body-md text-on-surface-variant">
            Sign in to lock your prediction for {overName}.
          </p>
          <Link to="/login?tab=login" state={{ from: { pathname: '/predictions' } }}>
            <Button size="sm" icon={<LogIn className="size-4" aria-hidden />}>
              Sign In to Predict
            </Button>
          </Link>
        </div>
      ) : (
        <>
          <div
            className="grid grid-cols-1 gap-gutter-md sm:grid-cols-3"
            role="radiogroup"
            aria-label={`${overName} run range`}
          >
            {BUCKETS.map((b) => {
              const active = selected === b.value
              return (
                <button
                  key={b.value}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setSelection({ key: windowKey!, bucket: b.value })}
                  className={`flex flex-col gap-2 rounded-xl border p-gutter-md text-left transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
                    active
                      ? 'border-2 border-primary bg-primary-container shadow-lift'
                      : 'border-outline-variant bg-surface-container-low shadow-card hover:-translate-y-0.5 hover:border-primary/60 hover:shadow-lift'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`font-headline text-headline-md tabular-nums ${active ? 'text-on-primary-container' : 'text-on-surface'}`}
                    >
                      {b.label}
                    </span>
                    {active && <CheckCircle2 className="size-5 text-primary" aria-hidden />}
                    {!active && <span className="size-5 rounded-full border-2 border-outline-variant" aria-hidden />}
                  </div>
                  <span
                    className={`font-body text-body-sm ${active ? 'text-on-primary-container' : 'text-on-surface-variant'}`}
                  >
                    {b.hint}
                  </span>
                </button>
              )
            })}
          </div>

          {currentOutcome?.kind === 'error' && (
            <p role="alert" className="font-body text-body-sm text-error">
              {currentOutcome.message}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-gutter-sm rounded-md border border-outline-variant bg-surface-container-low p-gutter-md">
            <div className="flex items-center gap-2">
              {selected ? (
                <LockOpen className="size-5 text-primary" aria-hidden />
              ) : (
                <Lock className="size-5 text-on-surface-variant" aria-hidden />
              )}
              <span className="font-body text-body-md text-on-surface">
                {selected ? (
                  <>
                    Selected:{' '}
                    <strong className="text-primary">{bucketLabel(selected)} runs</strong> for{' '}
                    {overName}
                  </>
                ) : (
                  `Choose a bracket to predict ${overName}.`
                )}
              </span>
            </div>
            <Button onClick={() => void handleSubmit()} disabled={!selected || submitting}>
              {submitting ? 'Locking…' : 'Lock Prediction'}
            </Button>
          </div>

          <p className="font-body text-body-sm text-on-surface-variant">{POINTS_RULES}</p>
        </>
      )}
    </article>
  )
}
