import { useEffect, useMemo, useState } from 'react'
import { useAuth } from '../../auth/AuthContext'
import { PageContainer } from '../../components/common/PageContainer'
import { PageHeader } from '../../components/common/PageHeader'
import { LoadingState } from '../../components/common/LoadingState'
import { EmptyState, ErrorState } from '../../components/common/FeedbackStates'
import { Button } from '../../components/ui/Button'
import { SimulatedBadge } from '../../components/ui/Badge'
import { Radio, History, Star } from 'lucide-react'
import { useLiveMatch } from '../live-match/useLiveMatch'
import { LIVE_MATCH_ID } from '../../services/matches'
import { getLeaderboard } from '../../services/predictions'
import { nextPredictionWindow } from '../../utils/prediction'
import type { LeaderboardEntry } from '../../types/prediction'
import { PredictionWindowCard } from './components/PredictionWindowCard'
import { LeaderboardPreview } from './components/LeaderboardPreview'

const LEADERBOARD_POLL_MS = 15_000

export function PredictionsPage() {
  const { user } = useAuth()
  const { summary, balls, loading, error, reload } = useLiveMatch(LIVE_MATCH_ID)
  const [board, setBoard] = useState<LeaderboardEntry[] | null>(null)
  const [boardLoading, setBoardLoading] = useState(true)

  const window = useMemo(
    () => (summary ? nextPredictionWindow(summary, balls) : null),
    [summary, balls],
  )
  const windowKey = window ? `${window.innings}:${window.over}` : null

  // Leaderboard: poll modestly; also refresh whenever the prediction window
  // advances (an over just settled). No fake realtime — settlement is the
  // only thing that changes the board.
  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        const entries = await getLeaderboard(LIVE_MATCH_ID)
        if (!cancelled) setBoard(entries)
      } catch {
        // Leaderboard is non-critical — keep last good data.
      } finally {
        if (!cancelled) setBoardLoading(false)
      }
    }
    void load()
    const timer = setInterval(() => void load(), LEADERBOARD_POLL_MS)
    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [windowKey])

  const myEntry = user ? board?.find((e) => e.userId === user.id) : undefined

  const headerSubtitle = summary
    ? `${summary.match.teamOne} vs ${summary.match.teamTwo} • Live over predictions`
    : 'Live over predictions'

  return (
    <PageContainer>
      <PageHeader
        title="Next-Over Predictions"
        subtitle={headerSubtitle}
        actions={
          <div className="flex items-center gap-2">
            <SimulatedBadge />
            {myEntry && (
              <div className="flex items-center gap-2 rounded-md border border-outline-variant bg-surface-container px-gutter-md py-2">
                <Star className="size-4 text-primary" aria-hidden />
                <span className="font-body text-body-sm text-on-surface-variant">
                  Your points:{' '}
                </span>
                <span className="font-headline text-headline-sm tabular-nums text-primary">
                  {myEntry.points}
                </span>
                <span className="font-body text-body-sm tabular-nums text-on-surface-variant">
                  ({myEntry.settledPredictions} settled)
                </span>
              </div>
            )}
          </div>
        }
      />

      {loading && !summary ? (
        <LoadingState label="Loading match data…" />
      ) : error && !summary ? (
        <ErrorState
          icon={Radio}
          title="Match data unavailable"
          description={error}
          action={
            <Button variant="secondary" size="sm" onClick={() => void reload()}>
              Retry
            </Button>
          }
        />
      ) : summary ? (
        <div className="flex flex-col gap-gutter-lg">
          <div className="grid grid-cols-1 items-start gap-gutter-lg lg:grid-cols-12">
            <PredictionWindowCard summary={summary} balls={balls} isAuthed={Boolean(user)} />

            {/* Aside: how it works + current standing */}
            <aside className="flex flex-col gap-gutter-md lg:col-span-5">
              <div className="rounded-xl border border-outline-variant bg-surface-container p-gutter-lg shadow-card">
                <h3 className="font-title text-title-md text-on-surface">How scoring works</h3>
                <ul className="mt-2 flex flex-col gap-1.5 font-body text-body-sm text-on-surface-variant">
                  <li>• One prediction per over, locked once the first ball is bowled.</li>
                  <li>• Exact bucket = 10 points, adjacent bucket = 3 points.</li>
                  <li>• Points are awarded only after the over is settled.</li>
                </ul>
              </div>

              {myEntry && (
                <div className="rounded-xl border border-outline-variant bg-surface-container p-gutter-lg shadow-card">
                  <h3 className="font-title text-title-md text-on-surface">Your standing</h3>
                  <p className="mt-1 font-body text-body-md text-on-surface">
                    Rank #{board!.findIndex((e) => e.userId === user!.id) + 1} •{' '}
                    <span className="font-bold text-primary">{myEntry.points} pts</span> •{' '}
                    {myEntry.settledPredictions} settled
                  </p>
                </div>
              )}
            </aside>
          </div>

          <LeaderboardPreview entries={board} loading={boardLoading} currentUserId={user?.id} />

          {/* Prediction history — no per-user GET endpoint exists, so this
              is an honest empty state rather than fabricated rows. */}
          <section className="flex flex-col gap-gutter-md">
            <h2 className="font-headline text-headline-md text-on-surface">Prediction History</h2>
            <EmptyState
              icon={History}
              title="Your prediction history isn't available yet"
              description="The API doesn't expose per-fan prediction history. Your settled points and rank appear on the leaderboard above."
            />
          </section>
        </div>
      ) : null}
    </PageContainer>
  )
}
