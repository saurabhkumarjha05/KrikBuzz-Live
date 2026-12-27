import { useCallback, useEffect, useState } from 'react'
import { Trophy } from 'lucide-react'
import { useAuth } from '../../auth/AuthContext'
import { PageContainer } from '../../components/common/PageContainer'
import { PageHeader } from '../../components/common/PageHeader'
import { LoadingState } from '../../components/common/LoadingState'
import { ErrorState } from '../../components/common/FeedbackStates'
import { Button } from '../../components/ui/Button'
import { LiveBadge, SimulatedBadge } from '../../components/ui/Badge'
import { getLeaderboard } from '../../services/predictions'
import { getMatchSummary, LIVE_MATCH_ID } from '../../services/matches'
import type { LeaderboardEntry } from '../../types/prediction'
import type { MatchSummaryResponse } from '../../types/match'
import { PodiumCard } from './components/PodiumCard'
import { LeaderboardTable } from './components/LeaderboardTable'

const POLL_MS = 15_000
const PODIUM_SIZE = 3

export function LeaderboardPage() {
  const { user } = useAuth()
  const [entries, setEntries] = useState<LeaderboardEntry[] | null>(null)
  const [match, setMatch] = useState<MatchSummaryResponse['match'] | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const [board, summary] = await Promise.all([
        getLeaderboard(LIVE_MATCH_ID),
        getMatchSummary(LIVE_MATCH_ID),
      ])
      setEntries(board)
      setMatch(summary.match)
      setError(null)
    } catch {
      setError('Could not load the leaderboard. Check your connection and retry.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    const kickoff = setTimeout(() => void load(), 0)
    const timer = setInterval(() => void load(), POLL_MS)
    return () => {
      clearTimeout(kickoff)
      clearInterval(timer)
    }
  }, [load])

  const myIndex = user ? entries?.findIndex((e) => e.userId === user.id) ?? -1 : -1
  const myEntry = myIndex >= 0 ? entries![myIndex]! : null
  const podium = entries?.slice(0, PODIUM_SIZE) ?? []
  const rest = entries?.slice(PODIUM_SIZE) ?? []

  return (
    <PageContainer>
      <PageHeader
        title="Prediction Leaderboard"
        subtitle={
          match
            ? `${match.teamOne} vs ${match.teamTwo}${match.status === 'LIVE' ? ' • Live' : ''} — settled prediction points`
            : 'Settled prediction points for the live match'
        }
        actions={
          <div className="flex items-center gap-gutter-sm">
            {match?.status === 'LIVE' && <LiveBadge />}
            <SimulatedBadge />
            <Button variant="secondary" size="sm" onClick={() => void load()}>
              Refresh
            </Button>
          </div>
        }
      />

      {loading && !entries ? (
        <LoadingState label="Loading leaderboard…" />
      ) : error && !entries ? (
        <ErrorState
          icon={Trophy}
          title="Leaderboard unavailable"
          description={error}
          action={
            <Button variant="secondary" size="sm" onClick={() => void load()}>
              Retry
            </Button>
          }
        />
      ) : entries ? (
        <div className="flex flex-col gap-gutter-lg">
          {/* Your standing */}
          {user && (
            <div className="flex flex-wrap items-center justify-between gap-gutter-sm rounded-xl border border-primary/50 bg-linear-to-r from-primary-container to-accent-container/60 px-gutter-md py-3 shadow-card">
              <span className="font-label text-label-md text-on-primary-container">
                Your Rank:{' '}
                <strong className="tabular-nums text-primary">
                  {myEntry ? `#${myIndex + 1}` : '—'}
                </strong>
              </span>
              <span className="font-mono text-mono-md tabular-nums text-on-primary-container">
                {myEntry
                  ? `${myEntry.points} pts • ${myEntry.settledPredictions} settled`
                  : 'Not ranked yet — settle a prediction to appear'}
              </span>
            </div>
          )}

          {/* Top-3 podium — stacked 1-2-3 on mobile; classic 2-1-3 arrangement
              on md+ via order utilities (rank 1 stays visually centred). */}
          {podium.length > 0 && (
            <section aria-label="Top Three Predictors">
              <div
                className={`grid grid-cols-1 items-stretch gap-gutter-md ${
                  podium.length === 1
                    ? 'md:grid-cols-1 md:max-w-md md:mx-auto'
                    : podium.length === 2
                      ? 'md:grid-cols-2'
                      : 'md:grid-cols-3'
                }`}
              >
                {podium.map((e, i) => {
                  const rank = (i + 1) as 1 | 2 | 3
                  const orderClass =
                    podium.length === 3
                      ? rank === 1
                        ? 'md:order-2'
                        : rank === 2
                          ? 'md:order-1'
                          : 'md:order-3'
                      : ''
                  return (
                    <PodiumCard
                      key={e.userId}
                      entry={e}
                      rank={rank}
                      isMe={e.userId === user?.id}
                      className={orderClass}
                    />
                  )
                })}
              </div>
            </section>
          )}

          {/* Remaining fans — compact, scrollable ranking list */}
          {entries.length > 0 && rest.length > 0 && (
            <section className="flex flex-col gap-gutter-md">
              <h2 className="font-headline text-headline-md text-on-surface">All Fans</h2>
              <LeaderboardTable
                entries={rest}
                currentUserId={user?.id}
                startRank={podium.length + 1}
                compact
                scrollable
              />
            </section>
          )}
          {entries.length === 0 && (
            <LeaderboardTable entries={[]} currentUserId={user?.id} />
          )}
        </div>
      ) : null}
    </PageContainer>
  )
}
