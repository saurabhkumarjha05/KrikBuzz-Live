import { useMemo } from 'react'
import { Sparkles } from 'lucide-react'
import type { BallDto, CommentaryDto } from '../../../types/match'
import { DeliveryChip } from '../../../components/match/DeliveryChip'
import { deliveryOutcome, overLabel } from '../../../utils/match'

interface CommentaryPanelProps {
  balls: BallDto[]
  commentaries: CommentaryDto[]
  /** Number of most-recent deliveries to render. */
  limit?: number
}

const WICKET_BG = 'bg-error-container/20'

/**
 * Ball-by-ball timeline, newest first. Each row pairs a delivery with its
 * persisted AI commentary (matched by ballId); deliveries without commentary
 * yet fall back to a factual outcome line — nothing is fabricated.
 */
export function CommentaryPanel({ balls, commentaries, limit = 40 }: CommentaryPanelProps) {
  const commentaryByBall = useMemo(
    () => new Map(commentaries.map((c) => [c.ballId, c.text])),
    [commentaries],
  )

  const rows = useMemo(
    () => [...balls].reverse().slice(0, limit),
    [balls, limit],
  )

  if (rows.length === 0) {
    return (
      <div className="rounded-xl border border-outline-variant bg-surface-container shadow-card p-gutter-lg">
        <p className="font-body text-body-md text-on-surface-variant">
          Ball-by-ball commentary will appear here as the match progresses.
        </p>
      </div>
    )
  }

  return (
    <div className="overflow-hidden rounded-xl border border-outline-variant bg-surface-container shadow-card">
      {rows.map((ball) => {
        const text = commentaryByBall.get(ball.id)
        const isWicket = ball.wickets > 0
        return (
          <article
            key={ball.seq}
            className={`flex items-start gap-gutter-md p-gutter-md ${isWicket ? WICKET_BG : ''}`}
          >
            <div className="flex w-14 shrink-0 flex-col items-center gap-1">
              <span className="font-mono text-mono-md tabular-nums text-on-surface-variant">
                {overLabel(ball)}
              </span>
              <DeliveryChip ball={ball} size="md" />
            </div>
            <div className="min-w-0 flex-1 basis-0">
              <h3
                className={`break-words font-title text-title-md ${isWicket ? 'text-on-error-container' : 'text-on-surface'}`}
              >
                {ball.bowler} to {ball.batter} — {deliveryOutcome(ball)}
                {ball.wickets > 1 ? ` ×${ball.wickets}` : ''}
              </h3>
              <p className="mt-1 font-body text-body-md text-pretty text-on-surface-variant">
                {text ?? (
                  <span className="inline-flex items-center gap-1">
                    <Sparkles className="size-3.5 text-tertiary" aria-hidden />
                    AI commentary pending for this delivery.
                  </span>
                )}
              </p>
            </div>
          </article>
        )
      })}
    </div>
  )
}
