import { useState } from 'react'
import { ChevronDown, Globe } from 'lucide-react'
import { Badge, LiveBadge } from '../../../components/ui/Badge'
import { LoadingState } from '../../../components/common/LoadingState'
import { EmptyState, ErrorState } from '../../../components/common/FeedbackStates'
import { Button } from '../../../components/ui/Button'
import { useProviderMatches } from '../useProviderMatches'
import type { ProviderMatchListItem, ProviderMatchStatus } from '../../../types/provider'

function statusBadge(status: ProviderMatchStatus) {
  switch (status) {
    case 'LIVE':
      return <LiveBadge />
    case 'COMPLETED':
      return <Badge tone="neutral">Completed</Badge>
    case 'SCHEDULED':
      return <Badge tone="primary">Scheduled</Badge>
    default:
      return <Badge tone="warning">Status unknown</Badge>
  }
}

function formatAge(ageMs: number): string {
  const s = Math.floor(ageMs / 1000)
  if (s < 60) return `${s}s ago`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m}m ago`
  return `${Math.floor(m / 60)}h ago`
}

function MatchCard({ match }: { match: ProviderMatchListItem }) {
  const [open, setOpen] = useState(false)
  const hasScorecard = match.innings.length > 0

  return (
    <article className="rounded-xl border border-outline-variant bg-surface-container p-gutter-md shadow-card">
      <header className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <div className="flex min-w-0 flex-wrap items-center gap-gutter-sm">
          {statusBadge(match.status)}
          <div className="min-w-0">
            <h3 className="truncate font-headline text-headline-sm text-on-surface">{match.name}</h3>
            <p className="font-body text-body-sm text-on-surface-variant">
              {[match.venue, match.matchType, match.date].filter(Boolean).join(' • ') || 'Fixture details unavailable'}
            </p>
          </div>
        </div>
        {match.stale && <Badge tone="warning">Stale data</Badge>}
      </header>

      {(match.status === 'LIVE' || match.status === 'COMPLETED') &&
        (hasScorecard ? (
          <div className="mt-gutter-sm overflow-x-auto">
          <table className="w-full font-body text-body-sm">
            <thead>
              <tr className="text-left font-label text-label-sm uppercase tracking-wider text-on-surface-variant">
                <th className="py-1 pr-3">Innings</th>
                <th className="py-1 pr-3">Runs</th>
                <th className="py-1 pr-3">Wkts</th>
                <th className="py-1 pr-3">Overs</th>
                <th className="py-1">Run rate</th>
              </tr>
            </thead>
            <tbody>
              {match.innings.map((inn) => (
                <tr key={inn.inning} className="border-t border-outline-variant/60 tabular-nums">
                  <td className="py-1.5 pr-3 text-on-surface-variant">
                    {inn.battingTeam ?? `Innings ${inn.inning}`}
                  </td>
                  <td className="py-1.5 pr-3 font-semibold text-on-surface">{inn.runs ?? '—'}</td>
                  <td className="py-1.5 pr-3 text-on-surface">{inn.wickets ?? '—'}</td>
                  <td className="py-1.5 pr-3 text-on-surface">{inn.overs ?? '—'}</td>
                  <td className="py-1.5 text-on-surface-variant">
                    {inn.runRate != null ? inn.runRate.toFixed(2) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        ) : (
          <div className="mt-gutter-sm flex flex-wrap gap-gutter-md font-body text-body-sm">
            {match.teamAScore && (
              <span className="tabular-nums text-on-surface">
                {match.teamA ?? 'Team 1'}: <span className="font-semibold">{match.teamAScore}</span>
              </span>
            )}
            {match.teamBScore && (
              <span className="tabular-nums text-on-surface">
                {match.teamB ?? 'Team 2'}: <span className="font-semibold">{match.teamBScore}</span>
              </span>
            )}
            {!match.teamAScore && !match.teamBScore && (
              <span className="text-on-surface-variant">Score updates pending</span>
            )}
          </div>
        ))}

      <footer className="mt-gutter-sm flex flex-wrap items-center justify-between gap-gutter-sm">
        <p className="font-body text-body-sm text-on-surface-variant">
          {hasScorecard
            ? 'Scorecard-level data'
            : 'Scorecard not yet available'}
          {match.tossWinner ? ` • Toss: ${match.tossWinner}` : ''}
          {match.matchWinner ? ` • Winner: ${match.matchWinner}` : ''}
        </p>
        <div className="flex items-center gap-gutter-sm">
          <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums">
            Updated {formatAge(match.ageMs)}
          </span>
          {hasScorecard && (
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              aria-expanded={open}
              className="inline-flex items-center gap-1 font-label text-label-lg text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              {open ? 'Hide' : 'Scorecard'}
              <ChevronDown className={`size-4 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden />
            </button>
          )}
        </div>
      </footer>

      {open && hasScorecard && (
        <div className="mt-gutter-sm flex flex-col gap-gutter-md border-t border-outline-variant/60 pt-gutter-sm">
          {match.innings.map((inn) => {
            const topBat = [...(inn.batting ?? [])]
              .filter((b) => b.runs != null)
              .sort((a, b) => (b.runs ?? 0) - (a.runs ?? 0))
              .slice(0, 5)
            const topBowl = [...(inn.bowling ?? [])]
              .filter((b) => b.wickets != null || b.runs != null)
              .sort((a, b) => (b.wickets ?? 0) - (a.wickets ?? 0) || (a.runs ?? 0) - (b.runs ?? 0))
              .slice(0, 5)
            if (topBat.length === 0 && topBowl.length === 0) return null
            return (
              <div key={inn.inning}>
                <p className="mb-1 font-label text-label-sm uppercase tracking-wider text-on-surface-variant">
                  Innings {inn.inning}
                  {inn.runs != null ? ` • ${inn.runs}/${inn.wickets ?? '—'} (${inn.overs ?? '—'} ov)` : ''}
                </p>
                <div className="grid grid-cols-1 gap-gutter-md sm:grid-cols-2">
                  {topBat.length > 0 && (
                    <table className="w-full font-body text-body-sm">
                      <thead>
                        <tr className="text-left font-label text-label-sm uppercase tracking-wider text-on-surface-variant">
                          <th className="py-1 pr-2">Batter</th>
                          <th className="py-1 pr-2">R</th>
                          <th className="py-1 pr-2">B</th>
                          <th className="py-1">SR</th>
                        </tr>
                      </thead>
                      <tbody>
                        {topBat.map((b, i) => (
                          <tr key={`${b.name}-${i}`} className="border-t border-outline-variant/60 tabular-nums">
                            <td className="max-w-[10rem] truncate py-1 pr-2 text-on-surface" title={b.name}>
                              {b.name}
                            </td>
                            <td className="py-1 pr-2 font-semibold text-on-surface">{b.runs}</td>
                            <td className="py-1 pr-2 text-on-surface-variant">{b.balls ?? '—'}</td>
                            <td className="py-1 text-on-surface-variant">
                              {b.strikeRate != null ? b.strikeRate.toFixed(0) : '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                  {topBowl.length > 0 && (
                    <table className="w-full font-body text-body-sm">
                      <thead>
                        <tr className="text-left font-label text-label-sm uppercase tracking-wider text-on-surface-variant">
                          <th className="py-1 pr-2">Bowler</th>
                          <th className="py-1 pr-2">O</th>
                          <th className="py-1 pr-2">R</th>
                          <th className="py-1">W</th>
                        </tr>
                      </thead>
                      <tbody>
                        {topBowl.map((b, i) => (
                          <tr key={`${b.name}-${i}`} className="border-t border-outline-variant/60 tabular-nums">
                            <td className="max-w-[10rem] truncate py-1 pr-2 text-on-surface" title={b.name}>
                              {b.name}
                            </td>
                            <td className="py-1 pr-2 text-on-surface-variant">{b.overs ?? '—'}</td>
                            <td className="py-1 pr-2 text-on-surface-variant">{b.runs ?? '—'}</td>
                            <td className="py-1 font-semibold text-on-surface">{b.wickets ?? '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            )
          })}
          <p className="font-body text-body-sm text-on-surface-variant">
            Ball-by-ball delivery data is not available from the current data provider plan.
            Figures update at scorecard refresh intervals, not ball-by-ball.
          </p>
        </div>
      )}
    </article>
  )
}

/**
 * "Real Matches" section — provider-sourced fixtures shown alongside the
 * demo match. Clearly labeled, scorecard-level only, with honest staleness
 * indicators. Never shows synthetic deliveries.
 */
export function RealMatchesSection() {
  const { matches, loading, error, reload } = useProviderMatches()

  return (
    <section
      id="live-cricket"
      className="flex flex-col gap-gutter-md scroll-mt-24"
    >
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <div>
          <h2 className="font-headline text-headline-md text-on-surface">Live Cricket</h2>
          <p className="font-body text-body-sm text-on-surface-variant">
            Real fixtures via CricketData — scorecard and summary updates.
            Ball-by-ball delivery data is not provided by the source.
          </p>
        </div>
        <Badge tone="neutral">
          <Globe className="size-3" aria-hidden /> Data: CricketData
        </Badge>
      </div>

      {loading && !matches ? (
        <LoadingState label="Loading real matches…" />
      ) : error && !matches ? (
        <ErrorState
          icon={Globe}
          title="Real match data unavailable"
          description={error}
          action={
            <Button variant="secondary" size="sm" onClick={() => void reload()}>
              Retry
            </Button>
          }
        />
      ) : !matches || matches.length === 0 ? (
        <EmptyState
          icon={Globe}
          title="No real matches being tracked"
          description="When live fixtures are detected by the data provider they will appear here with scorecard updates."
        />
      ) : (
        <div className="grid grid-cols-1 gap-gutter-md lg:grid-cols-2">
          {matches.map((m) => (
            <MatchCard key={`${m.providerMatchId}:${m.matchDate ?? ''}`} match={m} />
          ))}
        </div>
      )}

      {error && matches && matches.length > 0 && (
        <p className="font-body text-body-sm text-on-surface-variant" role="status">
          Refresh failed — showing last known data. {error}
        </p>
      )}
    </section>
  )
}
