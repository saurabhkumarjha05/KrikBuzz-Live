import { Link } from 'react-router-dom'
import { Trophy } from 'lucide-react'
import type { LeaderboardEntry } from '../../../types/prediction'
import { SectionHeader } from '../../../components/common/SectionHeader'
import { LoadingState } from '../../../components/common/LoadingState'
import { EmptyState } from '../../../components/common/FeedbackStates'

interface LeaderboardPreviewProps {
  entries: LeaderboardEntry[] | null
  loading: boolean
  /** Current user's id — their row is highlighted. */
  currentUserId?: string
}

const PREVIEW_COUNT = 5

/** Top-5 settled-prediction leaderboard + the signed-in fan's standing. */
export function LeaderboardPreview({ entries, loading, currentUserId }: LeaderboardPreviewProps) {
  return (
    <section className="flex flex-col gap-gutter-md">
      <SectionHeader
        title="Fan Leaderboard"
        subtitle="Settled predictions only — exact bucket 10 pts, adjacent 3 pts"
        action={
          <Link
            to="/leaderboard"
            className="font-label text-label-md text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            Full board →
          </Link>
        }
      />

      {loading && !entries ? (
        <LoadingState label="Loading leaderboard…" />
      ) : !entries || entries.length === 0 ? (
        <EmptyState
          icon={Trophy}
          title="No settled predictions yet"
          description="Points appear here once overs are settled. Be the first to lock a correct call."
        />
      ) : (
        <>
          <ol className="overflow-hidden rounded-xl border border-outline-variant bg-surface-container shadow-card">
            {entries.slice(0, PREVIEW_COUNT).map((e, i) => {
              const isMe = e.userId === currentUserId
              return (
                <li
                  key={e.userId}
                  className={`flex items-center gap-gutter-md px-gutter-md py-3 ${
                    i > 0 ? 'border-t border-outline-variant' : ''
                  } ${isMe ? 'bg-primary-container/50' : ''}`}
                >
                  <span className="w-6 shrink-0 text-center font-mono text-mono-md tabular-nums text-on-surface-variant">
                    {i + 1}
                  </span>
                  <span className="min-w-0 flex-1 truncate font-body text-body-md font-semibold text-on-surface">
                    {e.name}
                    {isMe && <span className="ml-2 font-label text-label-sm text-primary">(you)</span>}
                  </span>
                  <span className="shrink-0 font-body text-body-sm tabular-nums text-on-surface-variant">
                    {e.settledPredictions} settled
                  </span>
                  <span className="shrink-0 font-headline text-title-md tabular-nums text-primary">
                    {e.points}
                  </span>
                </li>
              )
            })}
          </ol>

          {currentUserId &&
            entries.length > PREVIEW_COUNT &&
            !entries.slice(0, PREVIEW_COUNT).some((e) => e.userId === currentUserId) && (
              <p className="font-body text-body-sm text-on-surface-variant">
                You're ranked #{entries.findIndex((e) => e.userId === currentUserId) + 1} on the
                full leaderboard.
              </p>
            )}
        </>
      )}
    </section>
  )
}
