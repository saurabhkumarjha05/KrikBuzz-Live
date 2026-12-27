import type { LeaderboardEntry } from '../../../types/prediction'
import { Avatar } from '../../../components/ui/Avatar'
import { Trophy } from 'lucide-react'
import { EmptyState } from '../../../components/common/FeedbackStates'

interface LeaderboardTableProps {
  entries: LeaderboardEntry[]
  /** User id to highlight — their row is visually distinct. */
  currentUserId?: string
  /** Rank offset when the table starts below the podium (default 4). */
  startRank?: number
  /** Compact dense rows for the post-podium ranking list. */
  compact?: boolean
  /** Cap the list height and scroll vertically (large leaderboards). */
  scrollable?: boolean
}

/** Ranked table — rank is the array position (backend order is the
 *  authoritative sort: points DESC → settled DESC → name → userId). */
export function LeaderboardTable({
  entries,
  currentUserId,
  startRank = 1,
  compact = false,
  scrollable = false,
}: LeaderboardTableProps) {
  if (entries.length === 0) {
    return (
      <EmptyState
        icon={Trophy}
        title="No settled predictions yet"
        description="The leaderboard fills in as fans lock predictions and overs are settled. Exact bucket = 10 pts, adjacent = 3 pts."
      />
    )
  }

  const cellPad = compact ? 'px-3 py-2 sm:px-4' : 'px-4 py-3'
  const headPad = compact ? 'px-3 py-2 sm:px-4' : 'px-4 py-3'

  return (
    <div className="overflow-hidden rounded-xl border border-outline-variant bg-surface-container shadow-card">
      <div className={scrollable ? 'max-h-[24rem] overflow-auto overscroll-contain' : 'overflow-x-auto'}>
        <table className={`w-full border-collapse text-left ${compact ? 'min-w-[26rem]' : ''}`}>
          <thead className="sticky top-0 z-10 border-b border-outline-variant bg-surface-container-low">
            <tr>
              <th scope="col" className={`${headPad} font-label text-label-sm uppercase text-on-surface-variant`}>
                Rank
              </th>
              <th scope="col" className={`${headPad} font-label text-label-sm uppercase text-on-surface-variant`}>
                Fan
              </th>
              <th scope="col" className={`${headPad} text-right font-label text-label-sm uppercase text-on-surface-variant`}>
                Settled
              </th>
              <th scope="col" className={`${headPad} text-right font-label text-label-sm uppercase text-on-surface-variant`}>
                Points
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-outline-variant">
            {entries.map((e, i) => {
              const isMe = e.userId === currentUserId
              return (
                <tr key={e.userId} className={isMe ? 'bg-primary-container' : ''}>
                  <td
                    className={`${cellPad} font-mono text-mono-md tabular-nums ${isMe ? 'font-bold text-primary' : 'text-on-surface'}`}
                  >
                    #{startRank + i}
                  </td>
                  <td className={`${cellPad} max-w-0`}>
                    <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
                      <Avatar name={e.name} size={compact ? 'sm' : 'md'} />
                      <span
                        className={`truncate font-body ${compact ? 'text-body-sm' : 'text-body-md'} ${isMe ? 'font-bold text-on-primary-container' : 'font-semibold text-on-surface'}`}
                      >
                        {e.name}
                        {isMe && <span className="ml-1.5 font-label text-label-sm text-primary">(you)</span>}
                      </span>
                    </div>
                  </td>
                  <td className={`${cellPad} text-right font-mono text-mono-md tabular-nums text-on-surface-variant`}>
                    {e.settledPredictions}
                  </td>
                  <td
                    className={`${cellPad} text-right font-mono text-mono-md font-bold tabular-nums ${isMe ? 'text-primary' : 'text-on-surface'}`}
                  >
                    {e.points}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
