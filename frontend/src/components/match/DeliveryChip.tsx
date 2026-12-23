import type { BallDto } from '../../types/match'
import { deliveryChipLabel, overLabel } from '../../utils/match'

interface DeliveryChipProps {
  ball: Pick<BallDto, 'over' | 'ballInOver' | 'totalRuns' | 'wickets'>
  /** 'sm' = strip chips (w-7), 'md' = timeline chips (w-8/w-9) */
  size?: 'sm' | 'md'
  /** Show the over label beneath the chip (timeline style). */
  showOver?: boolean
  className?: string
}

/**
 * Circular delivery-outcome chip per the Stitch last-6/timeline pattern:
 * W → error, 4 → success, 6 → primary, otherwise neutral; dot balls muted.
 */
export function DeliveryChip({ ball, size = 'md', showOver = false, className = '' }: DeliveryChipProps) {
  const isWicket = ball.wickets > 0
  const isFour = !isWicket && ball.totalRuns === 4
  const isSix = !isWicket && ball.totalRuns === 6
  const isDot = !isWicket && ball.totalRuns === 0

  const chipClass = isWicket
    ? 'border-error bg-error-container font-bold text-on-error-container'
    : isSix
      ? 'border-transparent bg-primary font-bold text-on-primary'
      : isFour
        ? 'border-success bg-success-container font-bold text-on-success-container'
        : isDot
          ? 'border-transparent bg-surface-container-highest text-on-surface-variant'
          : 'border-transparent bg-surface-container-highest text-on-surface'

  const sizeClass = size === 'sm' ? 'size-7 text-mono-sm' : 'size-8 text-mono-md sm:size-9'

  return (
    <span className={`inline-flex flex-col items-center gap-1 ${className}`}>
      <span
        className={`flex ${sizeClass} items-center justify-center rounded-full border ${chipClass} shadow-card tabular-nums`}
        aria-label={`${overLabel(ball)}: ${deliveryChipLabel(ball)}${isWicket ? 'icket' : ' runs'}`}
      >
        {deliveryChipLabel(ball)}
      </span>
      {showOver && (
        <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums">
          {overLabel(ball)}
        </span>
      )}
    </span>
  )
}
