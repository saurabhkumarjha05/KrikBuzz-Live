import { Link } from 'react-router-dom'
import { Sparkles, Target } from 'lucide-react'
import type { BallDto, CommentaryDto, MatchScore } from '../../../types/match'
import { deliveryOutcome, overLabel } from '../../../utils/match'

interface RecentUpdatesCardProps {
  balls: BallDto[]
  commentaries: CommentaryDto[]
  score: MatchScore | null
}

interface UpdateItem {
  key: string
  label: string
  text: string
}

/**
 * "Recent Ball Updates" aside — merges persisted AI commentary with ball
 * records by ballId; falls back to a factual outcome line when no
 * commentary exists for a delivery. Nothing is fabricated.
 */
export function RecentUpdatesCard({ balls, commentaries, score }: RecentUpdatesCardProps) {
  const commentaryByBall = new Map(commentaries.map((c) => [c.ballId, c.text]))
  const lastBalls = balls.slice(-5).reverse()

  const items: UpdateItem[] = lastBalls.map((ball) => ({
    key: ball.id,
    label: overLabel(ball),
    text:
      commentaryByBall.get(ball.id) ??
      `${ball.batter} off ${ball.bowler} — ${deliveryOutcome(ball)}`,
  }))

  const current = score?.current ?? null
  const nextOver = current ? Math.floor(current.legalBalls / 6) + 1 : 1

  return (
    <aside className="flex flex-col justify-between gap-gutter-md rounded-xl border border-outline-variant bg-surface-container p-gutter-lg shadow-card">
      <div className="flex flex-col gap-gutter-sm">
        <div className="flex items-center justify-between">
          <h2 className="font-headline text-headline-sm text-on-surface">Recent Ball Updates</h2>
          {current && (
            <span className="font-mono text-mono-sm text-primary tabular-nums">
              Ov {current.oversDisplay}
            </span>
          )}
        </div>

        {items.length === 0 ? (
          <p className="font-body text-body-sm text-on-surface-variant">
            No deliveries recorded yet — updates will appear here as the match starts.
          </p>
        ) : (
          <ul className="flex flex-col divide-y divide-outline-variant">
            {items.map((item) => (
              <li key={item.key} className="flex items-start gap-3 pt-gutter-sm first:pt-0">
                <span className="shrink-0 rounded bg-primary px-2 py-0.5 font-mono text-mono-sm font-bold tabular-nums text-on-primary">
                  {item.label}
                </span>
                <p className="font-body text-body-sm text-on-surface">{item.text}</p>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="grid grid-cols-2 gap-gutter-sm border-t border-outline-variant pt-gutter-sm">
        <Link
          to="/predictions"
          className="flex items-center justify-center gap-1.5 rounded border border-outline-variant bg-surface-container-high px-3 py-2 text-center font-label text-label-md text-on-surface transition-colors duration-100 hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <Target className="size-4" aria-hidden />
          Predict Over {nextOver}
        </Link>
        <Link
          to="/ask"
          className="flex items-center justify-center gap-1.5 rounded bg-primary-container px-3 py-2 text-center font-label text-label-md text-on-primary-container transition-opacity duration-100 hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <Sparkles className="size-4" aria-hidden />
          Ask Match AI
        </Link>
      </div>
    </aside>
  )
}
