import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import type { BallDto, MatchSummaryResponse } from '../../../types/match'
import { DeliveryChip } from '../../../components/match/DeliveryChip'
import { LiveBadge, SimulatedBadge } from '../../../components/ui/Badge'
import { LIVE_MATCH_ID } from '../../../services/matches'
import { inningsInCycle, ordinal, overLabel } from '../../../utils/match'

interface FeaturedMatchCardProps {
  summary: MatchSummaryResponse
  /** Persisted balls — used for the last-6 strip (tail of the array). */
  balls: BallDto[]
}

function teamName(summary: MatchSummaryResponse, key: 'teamOne' | 'teamTwo'): string {
  return key === 'teamOne' ? summary.match.teamOne : summary.match.teamTwo
}

/** Featured live-match hero card — all figures derived from the summary API. */
export function FeaturedMatchCard({ summary, balls }: FeaturedMatchCardProps) {
  const { match, score } = summary
  const current = score.current
  const last6 = balls.slice(-6)
  const oversPerInnings = match.oversPerInnings ?? 20

  const battingKey = current?.battingTeam ?? 'teamOne'
  const battingName = teamName(summary, battingKey)
  const otherKey = battingKey === 'teamOne' ? 'teamTwo' : 'teamOne'
  const otherName = teamName(summary, otherKey)

  // Most recent completed innings before the live one (innings numbers are
  // global across repeat cycles; `currentInnings` is the 1st/2nd slot).
  const previousInnings = score.innings.find(
    (i) => i.innings === (current?.innings ?? score.currentInnings) - 1 && i.isComplete,
  )

  // Need equation — derived only from persisted fields (target, legalBalls).
  let equation: { runs: number; balls: number; rrr: number } | null = null
  if (current?.target != null) {
    const ballsLeft = oversPerInnings * 6 - current.legalBalls
    const runsNeeded = current.target - current.runs
    if (ballsLeft > 0 && runsNeeded > 0) {
      equation = {
        runs: runsNeeded,
        balls: ballsLeft,
        rrr: runsNeeded / (ballsLeft / 6),
      }
    }
  }

  const statusLabel =
    match.status === 'LIVE'
      ? 'Live'
      : match.status === 'COMPLETED'
        ? 'Completed'
        : match.status === 'SCHEDULED'
          ? 'Scheduled'
          : 'Abandoned'

  return (
    <article className="flex flex-col justify-between gap-gutter-lg rounded-xl border border-outline-variant bg-surface-container p-gutter-lg shadow-lift">
      {/* Metadata bar */}
      <header className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <div className="flex flex-wrap items-center gap-gutter-sm">
          {match.status === 'LIVE' ? (
            <LiveBadge />
          ) : (
            <span className="rounded-full border border-outline-variant bg-surface-container-high px-2.5 py-0.5 font-label text-label-sm uppercase tracking-wider text-on-surface-variant">
              {statusLabel}
            </span>
          )}
          {match.id === LIVE_MATCH_ID && <SimulatedBadge />}
          <span className="font-label text-label-md text-on-surface-variant">
            {match.teamOne} vs {match.teamTwo}
          </span>
        </div>
        {current && (
          <span className="font-mono text-mono-sm text-primary tabular-nums">
            {ordinal(inningsInCycle(current.innings))} Innings
            {current.target != null ? ` • Target ${current.target}` : ''}
          </span>
        )}
      </header>

      {/* Scoreboard grid */}
      {current ? (
        <div className="grid grid-cols-1 gap-gutter-md sm:grid-cols-2">
          {/* Batting team */}
          <div className="flex items-center justify-between gap-gutter-md rounded-xl border border-primary bg-linear-to-br from-primary-container/70 to-surface-container-low p-gutter-md shadow-card">
            <div className="flex min-w-0 items-center gap-3">
              <div
                className="flex size-11 shrink-0 items-center justify-center rounded-full border border-primary bg-primary-container font-headline text-title-md text-on-primary-container"
                aria-hidden
              >
                {battingName.slice(0, 3).toUpperCase()}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="truncate font-headline text-headline-sm text-on-surface">{battingName}</h2>
                  <span className="size-2 shrink-0 rounded-full bg-primary" title="Batting" />
                </div>
                <p className="font-body text-body-sm text-on-surface-variant">
                  {equation
                    ? `Need ${equation.runs} in ${equation.balls} balls`
                    : `${current.oversDisplay} overs bowled`}
                </p>
              </div>
            </div>
            <div className="shrink-0 text-right">
              <div className="font-display text-display-md-mobile tabular-nums text-on-surface sm:text-display-md">
                {current.runs}/{current.wickets}
              </div>
              <div className="font-mono text-mono-md tabular-nums text-primary">{current.oversDisplay} ov</div>
            </div>
          </div>

          {/* Other team */}
          <div className="flex items-center justify-between gap-gutter-md rounded-xl border border-outline-variant bg-surface-container-low p-gutter-md transition-colors hover:border-primary/50">
            <div className="flex min-w-0 items-center gap-3">
              <div
                className="flex size-11 shrink-0 items-center justify-center rounded-full border border-outline bg-surface-container-highest font-headline text-title-md text-on-surface-variant"
                aria-hidden
              >
                {otherName.slice(0, 3).toUpperCase()}
              </div>
              <div className="min-w-0">
                <h2 className="truncate font-headline text-headline-sm text-on-surface">{otherName}</h2>
                <p className="font-body text-body-sm text-on-surface-variant">
                  {previousInnings
                    ? `${ordinal(inningsInCycle(previousInnings.innings))} innings completed`
                    : 'Awaiting first innings'}
                </p>
              </div>
            </div>
            <div className="shrink-0 text-right">
              {previousInnings ? (
                <>
                  <div className="font-display text-display-md-mobile tabular-nums text-on-surface-variant sm:text-display-md">
                    {previousInnings.runs}/{previousInnings.wickets}
                  </div>
                  <div className="font-mono text-mono-md tabular-nums text-on-surface-variant">
                    {previousInnings.oversDisplay} ov
                  </div>
                </>
              ) : (
                <div className="font-mono text-mono-md text-on-surface-variant">—</div>
              )}
            </div>
          </div>
        </div>
      ) : (
        <p className="font-body text-body-md text-on-surface-variant">
          {match.status === 'LIVE'
            ? 'Live — between innings, play resumes shortly.'
            : match.status === 'COMPLETED'
              ? 'Match completed.'
              : 'Play has not started yet.'}
        </p>
      )}

      {/* Need equation + last 6 */}
      {current && (
        <div className="flex flex-col justify-between gap-gutter-md border-t border-outline-variant pt-gutter-md sm:flex-row sm:items-center">
          <div className="flex items-center gap-2">
            <span className="font-mono text-mono-sm text-primary tabular-nums">
              CRR {current.runRate.toFixed(2)}
            </span>
            {equation && (
              <p className="font-label text-label-lg text-on-surface">
                {battingName} need {equation.runs} runs in {equation.balls} balls
              </p>
            )}
            {equation && (
              <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums">
                RRR {equation.rrr.toFixed(2)}
              </span>
            )}
          </div>
          {last6.length > 0 && (
            <div className="flex items-center gap-2">
              <span className="mr-1 font-label text-label-sm uppercase text-on-surface-variant">Last 6</span>
              {last6.map((b) => (
                <DeliveryChip key={b.seq} ball={b} size="sm" />
              ))}
            </div>
          )}
        </div>
      )}

      {/* Footer */}
      <footer className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <p className="font-body text-body-sm text-on-surface-variant">
          {balls.length > 0
            ? `Latest: ${balls[balls.length - 1].batter} off ${balls[balls.length - 1].bowler} — ${overLabel(balls[balls.length - 1])}`
            : 'No deliveries recorded yet.'}
        </p>
        <Link
          to="/live"
          className="inline-flex items-center gap-1 font-label text-label-lg text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          Full Match Centre
          <ArrowRight className="size-4" aria-hidden />
        </Link>
      </footer>
    </article>
  )
}
