import { Link } from 'react-router-dom'
import { Sparkles } from 'lucide-react'
import type { BallDto, MatchSummaryResponse } from '../../../types/match'
import { DeliveryChip } from '../../../components/match/DeliveryChip'
import { LiveBadge, SimulatedBadge } from '../../../components/ui/Badge'
import { LIVE_MATCH_ID } from '../../../services/matches'
import { inningsInCycle, ordinal, overLabel } from '../../../utils/match'
import { ConnectionBadge } from './ConnectionBadge'
import type { ConnectionState } from '../useLiveMatch'

interface ScoreboardHeroProps {
  summary: MatchSummaryResponse
  balls: BallDto[]
  venue: string | null
  connState: ConnectionState
}

function statusChip(status: MatchSummaryResponse['match']['status']) {
  if (status === 'LIVE') return <LiveBadge />
  const label =
    status === 'COMPLETED' ? 'Completed' : status === 'SCHEDULED' ? 'Scheduled' : 'Abandoned'
  return (
    <span className="rounded-full border border-outline-variant bg-surface-container-high px-2.5 py-0.5 font-label text-label-sm uppercase tracking-wider text-on-surface-variant">
      {label}
    </span>
  )
}

/** Broadcast scoreboard hero — figures come from the summary API + ball tail. */
export function ScoreboardHero({ summary, balls, venue, connState }: ScoreboardHeroProps) {
  const { match, score } = summary
  const current = score.current
  const last6 = balls.slice(-6)
  const oversPerInnings = match.oversPerInnings ?? 20

  const battingKey = current?.battingTeam ?? 'teamOne'
  const battingName = battingKey === 'teamOne' ? match.teamOne : match.teamTwo
  const otherName = battingKey === 'teamOne' ? match.teamTwo : match.teamOne

  const previousInnings = score.innings.find(
    (i) => i.innings === (current?.innings ?? score.currentInnings) - 1 && i.isComplete,
  )

  let need: { runs: number; balls: number } | null = null
  let rrr = 0
  if (current?.target != null) {
    const ballsLeft = oversPerInnings * 6 - current.legalBalls
    const runsNeeded = current.target - current.runs
    if (ballsLeft > 0 && runsNeeded > 0) {
      need = { runs: runsNeeded, balls: ballsLeft }
      rrr = runsNeeded / (ballsLeft / 6)
    }
  }

  return (
    <section
      aria-label="Live Scoreboard"
      className="flex flex-col gap-gutter-lg rounded-xl border border-outline-variant bg-surface-container p-gutter-lg shadow-lift"
    >
      {/* Metadata bar */}
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm border-b border-outline-variant pb-gutter-md">
        <div className="flex flex-wrap items-center gap-gutter-sm">
          {statusChip(match.status)}
          {match.id === LIVE_MATCH_ID && <SimulatedBadge />}
          <ConnectionBadge state={connState} />
          <h1 className="font-headline text-headline-sm text-on-surface">
            {match.teamOne} vs {match.teamTwo}
          </h1>
          {venue && (
            <span className="font-body text-body-sm text-on-surface-variant">{venue}</span>
          )}
        </div>
        <div className="flex items-center gap-gutter-md">
          {current && (
            <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums">
              {ordinal(inningsInCycle(current.innings))} Innings
              {current.target != null ? ` • Target ${current.target}` : ''}
            </span>
          )}
          <Link
            to="/ask"
            className="inline-flex items-center gap-1.5 rounded bg-primary-container px-3 py-1.5 font-label text-label-md text-on-primary-container transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <Sparkles className="size-4" aria-hidden />
            Ask AI
          </Link>
        </div>
      </div>

      {/* Primary score display */}
      <div className="grid grid-cols-1 items-center gap-gutter-lg lg:grid-cols-12">
        <div className="flex flex-col gap-gutter-md lg:col-span-7">
          {/* Batting team */}
          <div className="flex flex-col justify-between gap-gutter-md rounded-xl border border-primary bg-linear-to-br from-primary-container/70 to-surface-container-low p-gutter-md shadow-card sm:flex-row sm:items-center">
            <div className="flex items-center gap-4">
              <div
                className="flex size-14 shrink-0 items-center justify-center rounded-full border border-primary bg-primary-container font-headline text-headline-sm text-on-primary-container"
                aria-hidden
              >
                {battingName.slice(0, 3).toUpperCase()}
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-headline text-headline-md text-on-surface">{battingName}</span>
                  <span className="rounded bg-primary px-2 py-0.5 font-label text-label-sm uppercase text-on-primary">
                    Batting
                  </span>
                </div>
                <p className="mt-0.5 font-body text-body-sm text-on-surface-variant">
                  {need
                    ? `${battingName} need ${need.runs} runs in ${need.balls} balls`
                    : current
                      ? `${current.oversDisplay} overs bowled`
                      : 'Awaiting first ball'}
                </p>
              </div>
            </div>
            <div className="sm:text-right">
              <div className="font-display text-display-lg-mobile tabular-nums text-on-surface sm:text-display-lg">
                {current ? `${current.runs}/${current.wickets}` : '—'}
              </div>
              <div className="font-mono text-mono-md tabular-nums text-primary">
                {current ? `${current.oversDisplay} Overs` : ''}
              </div>
            </div>
          </div>

          {/* Other team — most recent completed innings */}
          <div className="flex items-center justify-between gap-gutter-md rounded-xl border border-outline-variant bg-surface-container-low px-gutter-md py-3 transition-colors hover:border-primary/50">
            <div className="flex min-w-0 items-center gap-3">
              <div
                className="flex size-9 shrink-0 items-center justify-center rounded-full border border-outline bg-surface-container-highest font-label text-label-md text-on-surface-variant"
                aria-hidden
              >
                {otherName.slice(0, 3).toUpperCase()}
              </div>
              <span className="truncate font-title text-title-md text-on-surface-variant">
                {otherName}
                {previousInnings ? ` • ${ordinal(inningsInCycle(previousInnings.innings))} Innings` : ''}
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {previousInnings ? (
                <>
                  <span className="font-headline text-headline-sm tabular-nums text-on-surface-variant">
                    {previousInnings.runs}/{previousInnings.wickets}
                  </span>
                  <span className="font-mono text-mono-sm tabular-nums text-on-surface-variant">
                    ({previousInnings.oversDisplay} ov)
                  </span>
                </>
              ) : (
                <span className="font-mono text-mono-sm text-on-surface-variant">—</span>
              )}
            </div>
          </div>
        </div>

        {/* Telemetry + last 6 */}
        <div className="flex flex-col gap-gutter-md lg:col-span-5">
          <div className="grid grid-cols-3 gap-gutter-sm">
            <div className="rounded-lg border border-outline-variant bg-surface-container-low p-3">
              <span className="block font-label text-label-sm uppercase text-on-surface-variant">
                CRR
              </span>
              <span className="mt-0.5 block font-headline text-headline-md tabular-nums text-on-surface">
                {current ? current.runRate.toFixed(2) : '—'}
              </span>
            </div>
            <div className="rounded-lg border border-outline-variant bg-surface-container-low p-3">
              <span className="block font-label text-label-sm uppercase text-on-surface-variant">
                RRR
              </span>
              <span
                className={`mt-0.5 block font-headline text-headline-md tabular-nums ${need ? 'text-primary' : 'text-on-surface'}`}
              >
                {need ? rrr.toFixed(2) : '—'}
              </span>
            </div>
            <div className="rounded-lg border border-outline-variant bg-surface-container-low p-3">
              <span className="block font-label text-label-sm uppercase text-on-surface-variant">
                Target
              </span>
              <span className="mt-0.5 block font-headline text-headline-md tabular-nums text-on-surface">
                {current?.target ?? '—'}
              </span>
            </div>
          </div>

          <div className="flex flex-col gap-gutter-sm rounded-lg border border-outline-variant bg-surface-container-low p-gutter-md">
            <div className="flex items-center justify-between">
              <span className="font-label text-label-md text-on-surface">Last 6 Deliveries</span>
              {last6.length > 0 && (
                <span className="font-mono text-mono-sm tabular-nums text-on-surface-variant">
                  {overLabel(last6[0]!)} → {overLabel(last6[last6.length - 1]!)}
                </span>
              )}
            </div>
            {last6.length === 0 ? (
              <p className="font-body text-body-sm text-on-surface-variant">
                No deliveries recorded yet.
              </p>
            ) : (
              <div className="grid grid-cols-6 gap-2">
                {last6.map((b) => (
                  <DeliveryChip key={b.seq} ball={b} size="md" showOver />
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}
