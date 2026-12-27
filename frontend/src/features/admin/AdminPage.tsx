import { Link } from 'react-router-dom'
import { RefreshCw, Server, Tv, Trophy } from 'lucide-react'
import { PageContainer } from '../../components/common/PageContainer'
import { PageHeader } from '../../components/common/PageHeader'
import { LoadingState } from '../../components/common/LoadingState'
import { ErrorState, EmptyState } from '../../components/common/FeedbackStates'
import { Button } from '../../components/ui/Button'
import { Badge, LiveBadge } from '../../components/ui/Badge'
import { useAdminDashboard } from './useAdminDashboard'
import { LIVE_MATCH_ID } from '../../services/matches'
import { StatCard } from './components/StatCard'
import { DeliveryEventsTable } from './components/DeliveryEventsTable'
import type { MatchStatus } from '../../types/match'

const STATUS_TONE: Record<MatchStatus, 'live' | 'success' | 'warning' | 'neutral'> = {
  LIVE: 'live',
  SCHEDULED: 'warning',
  COMPLETED: 'success',
  ABANDONED: 'neutral',
  ARCHIVED: 'neutral',
}

export function AdminPage() {
  const { data, loading, error, reload } = useAdminDashboard()

  const match = data?.summary?.match ?? null
  const score = data?.summary?.score.current ?? null
  const venue = data?.matches.find((e) => e.match.id === LIVE_MATCH_ID)?.match.venue ?? null
  const apiOk = data ? !data.healthError : false

  return (
    <PageContainer>
      <PageHeader
        title="Admin Dashboard"
        subtitle="Live platform telemetry — matches, delivery stream and API health."
        actions={
          <div className="flex flex-wrap items-center gap-gutter-sm">
            {data && (
              <Badge tone={apiOk ? 'success' : 'error'} dot>
                API {apiOk ? 'Online' : 'Unreachable'}
              </Badge>
            )}
            <Link to="/live">
              <Button variant="secondary" size="sm">
                <Tv className="size-4" aria-hidden />
                View Live Match
              </Button>
            </Link>
            <Button variant="secondary" size="sm" onClick={() => void reload()}>
              <RefreshCw className="size-4" aria-hidden />
              Refresh
            </Button>
          </div>
        }
      />

      {loading && !data ? (
        <LoadingState label="Loading admin telemetry…" />
      ) : error && !data ? (
        <ErrorState
          icon={Server}
          title="Admin dashboard unavailable"
          description={error}
          action={
            <Button variant="secondary" size="sm" onClick={() => void reload()}>
              Retry
            </Button>
          }
        />
      ) : data ? (
        <div className="flex flex-col gap-gutter-lg">
          {/* Simulator status — derived from real match state; the backend
              auto-starts the simulator and exposes no control endpoints. */}
          <section className="flex flex-col gap-gutter-sm rounded-xl border border-outline-variant bg-surface-container p-gutter-lg shadow-card md:flex-row md:items-center md:justify-between">
            <div className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="font-headline text-headline-md text-on-surface">
                  Demo Match Simulator
                </h2>
                {match?.status === 'LIVE' ? (
                  <LiveBadge label="Running" />
                ) : match ? (
                  <Badge tone={STATUS_TONE[match.status]}>{match.status}</Badge>
                ) : null}
              </div>
              <p className="font-body text-body-md text-on-surface-variant">
                {match
                  ? `${match.teamOne} vs ${match.teamTwo}${venue ? ` • ${venue}` : ''}`
                  : 'No live match data'}
              </p>
            </div>
            <p className="max-w-xs font-body text-body-sm text-on-surface-variant">
              The simulator starts automatically with the backend — no start/stop
              controls are exposed by the API.
            </p>
          </section>

          {/* Telemetry stats — only real, API-backed values */}
          <section
            aria-label="Platform statistics"
            className="grid grid-cols-1 gap-gutter-md min-[420px]:grid-cols-2 lg:grid-cols-4"
          >
            <StatCard
              label="API Health"
              value={apiOk ? 'OK' : 'Down'}
              sub={data.health ? `status: ${data.health.status}` : 'unreachable'}
              tone={apiOk ? 'success' : 'error'}
            />
            <StatCard
              label="Match Status"
              value={match?.status ?? '—'}
              sub={match ? `${match.teamOne} vs ${match.teamTwo}` : undefined}
              tone={match?.status === 'LIVE' ? 'primary' : 'default'}
            />
            <StatCard
              label="Current Score"
              value={score ? `${score.runs}/${score.wickets}` : '—'}
              sub={score ? `${score.oversDisplay} ov • CRR ${score.runRate.toFixed(2)}` : undefined}
              tone="primary"
            />
            <StatCard
              label="Innings Played"
              value={String(data.summary?.score.innings.length ?? 0)}
              sub={data.summary ? `innings ${data.summary.score.currentInnings} in progress` : undefined}
            />
          </section>

          {/* Matches overview */}
          <section className="flex flex-col gap-gutter-md">
            <h2 className="font-headline text-headline-md text-on-surface">Matches</h2>
            <p className="font-body text-body-sm text-on-surface-variant md:hidden">
              Swipe horizontally to see all columns.
            </p>
            {data.matches.length === 0 ? (
              <EmptyState
                icon={Trophy}
                title="No matches"
                description="Persisted matches will appear here once created."
              />
            ) : (
              <div className="overflow-hidden rounded-xl border border-outline-variant bg-surface-container shadow-card">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[34rem] border-collapse text-left">
                    <thead className="border-b border-outline-variant bg-surface-container-low">
                      <tr>
                        <th scope="col" className="px-3 py-2.5 font-label text-label-sm uppercase text-on-surface-variant sm:px-4 sm:py-3">Match</th>
                        <th scope="col" className="px-3 py-2.5 font-label text-label-sm uppercase text-on-surface-variant sm:px-4 sm:py-3">Status</th>
                        <th scope="col" className="px-3 py-2.5 font-label text-label-sm uppercase text-on-surface-variant sm:px-4 sm:py-3">Score</th>
                        <th scope="col" className="px-3 py-2.5 text-right font-label text-label-sm uppercase text-on-surface-variant sm:px-4 sm:py-3">Innings</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-outline-variant">
                      {data.matches.map((e) => (
                        <tr key={e.match.id}>
                          <td className="px-3 py-2.5 font-body text-body-md font-semibold text-on-surface sm:px-4 sm:py-3">
                            {e.match.teamOne} vs {e.match.teamTwo}
                            {e.match.venue && (
                              <span className="block font-body text-body-sm font-normal text-on-surface-variant">
                                {e.match.venue}
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 sm:px-4 sm:py-3">
                            <Badge tone={STATUS_TONE[e.match.status]} dot={e.match.status === 'LIVE'}>
                              {e.match.status}
                            </Badge>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 font-mono text-mono-md tabular-nums text-on-surface sm:px-4 sm:py-3">
                            {e.score.current.runs}/{e.score.current.wickets}
                            <span className="text-on-surface-variant"> ({e.score.current.oversDisplay} ov)</span>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono text-mono-md tabular-nums text-on-surface-variant sm:px-4 sm:py-3">
                            {e.score.currentInnings}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>

          {/* Recent delivery events */}
          <section className="flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-headline-md text-on-surface">
                Recent Delivery Events
              </h2>
              <span className="font-mono text-mono-sm text-on-surface-variant">Live Event Stream</span>
            </div>
            <DeliveryEventsTable balls={data.recentBalls} commentary={data.commentary} />
          </section>
        </div>
      ) : null}
    </PageContainer>
  )
}
