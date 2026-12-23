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
}

/** Ranked table — rank is the array position (backend order is the
 *  authoritative sort: points DESC → settled DESC → name → userId). */
export function LeaderboardTable({
  entries,
  currentUserId,
  startRank = 1,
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

  return (
    <div className="overflow-hidden rounded-xl border border-outline-variant bg-surface-container shadow-card">
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left">
          <thead className="border-b border-outline-variant bg-surface-container-low">
            <tr>
              <th scope="col" className="px-4 py-3 font-label text-label-sm uppercase text-on-surface-variant">
                Rank
              </th>
              <th scope="col" className="px-4 py-3 font-label text-label-sm uppercase text-on-surface-variant">
                Fan
              </th>
              <th scope="col" className="px-4 py-3 text-right font-label text-label-sm uppercase text-on-surface-variant">
                Settled
              </th>
              <th scope="col" className="px-4 py-3 text-right font-label text-label-sm uppercase text-on-surface-variant">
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
                    className={`px-4 py-3 font-mono text-mono-md tabular-nums ${isMe ? 'font-bold text-primary' : 'text-on-surface'}`}
                  >
                    #{startRank + i}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <Avatar name={e.name} size="sm" />
                      <span
                        className={`font-body text-body-md ${isMe ? 'font-bold text-on-primary-container' : 'font-semibold text-on-surface'}`}
                      >
                        {e.name}
                        {isMe && <span className="ml-1.5 font-label text-label-sm text-primary">(you)</span>}
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-mono-md tabular-nums text-on-surface-variant">
                    {e.settledPredictions}
                  </td>
                  <td
                    className={`px-4 py-3 text-right font-mono text-mono-md font-bold tabular-nums ${isMe ? 'text-primary' : 'text-on-surface'}`}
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
