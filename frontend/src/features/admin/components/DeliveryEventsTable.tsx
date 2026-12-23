import type { BallDto, CommentaryDto } from '../../../types/match'
import { overLabel } from '../../../utils/match'
import { EmptyState } from '../../../components/common/FeedbackStates'
import { Activity } from 'lucide-react'

interface DeliveryEventsTableProps {
  balls: BallDto[]
  commentary: CommentaryDto[]
}

function outcomeChip(ball: BallDto) {
  if (ball.wickets > 0) {
    return 'bg-error-container text-on-error-container border-error'
  }
  if (ball.totalRuns === 0) return 'bg-surface-container-highest text-on-surface-variant'
  if (ball.totalRuns === 4) return 'bg-success-container text-on-success-container'
  if (ball.totalRuns === 6) return 'bg-primary text-on-primary'
  return 'bg-primary-container text-on-primary-container'
}

function outcomeLabel(ball: BallDto): string {
  if (ball.wickets > 0) return 'WICKET'
  if (ball.totalRuns === 0) return 'DOT'
  return `${ball.totalRuns} RUN${ball.totalRuns === 1 ? '' : 'S'}`
}

function timeLabel(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

export function DeliveryEventsTable({ balls, commentary }: DeliveryEventsTableProps) {
  if (balls.length === 0) {
    return (
      <EmptyState
        icon={Activity}
        title="No deliveries yet"
        description="Ball-by-ball events will appear here as the simulator records them."
      />
    )
  }

  const commentaryByBall = new Map(commentary.map((c) => [c.ballId, c.text]))

  return (
    <div className="overflow-hidden rounded-xl border border-outline-variant bg-surface-container shadow-card">
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left">
          <thead className="border-b border-outline-variant bg-surface-container-low">
            <tr>
              <th scope="col" className="px-4 py-3 font-label text-label-sm uppercase text-on-surface-variant">Ball</th>
              <th scope="col" className="px-4 py-3 font-label text-label-sm uppercase text-on-surface-variant">Matchup</th>
              <th scope="col" className="px-4 py-3 font-label text-label-sm uppercase text-on-surface-variant">Outcome</th>
              <th scope="col" className="px-4 py-3 font-label text-label-sm uppercase text-on-surface-variant">AI Commentary</th>
              <th scope="col" className="px-4 py-3 text-right font-label text-label-sm uppercase text-on-surface-variant">Time</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-outline-variant">
            {balls.map((b) => (
              <tr key={b.id} className="hover:bg-surface-container-high transition-colors">
                <td className="px-4 py-3 font-mono text-mono-md font-bold tabular-nums text-primary">
                  {overLabel(b)}
                </td>
                <td className="px-4 py-3 font-body text-body-md text-on-surface">
                  {b.bowler} → {b.batter}
                </td>
                <td className="px-4 py-3">
                  <span
                    className={`inline-block rounded-full border px-2.5 py-0.5 font-mono text-mono-sm font-bold ${outcomeChip(b)}`}
                  >
                    {outcomeLabel(b)}
                  </span>
                </td>
                <td className="max-w-56 truncate px-4 py-3 font-body text-body-sm text-on-surface-variant">
                  {commentaryByBall.get(b.id) ?? '—'}
                </td>
                <td className="px-4 py-3 text-right font-mono text-mono-sm tabular-nums text-on-surface-variant">
                  {timeLabel(b.bowledAt)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
