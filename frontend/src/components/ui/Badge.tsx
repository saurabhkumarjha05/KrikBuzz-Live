import type { ReactNode } from 'react'

export type BadgeTone = 'live' | 'success' | 'warning' | 'error' | 'neutral' | 'primary'

interface BadgeProps {
  children: ReactNode
  tone?: BadgeTone
  dot?: boolean
  className?: string
}

const tones: Record<BadgeTone, string> = {
  live: 'bg-primary text-on-primary border border-primary',
  primary: 'bg-primary-container text-on-primary-container border border-primary',
  success: 'bg-success-container text-on-success-container border border-success',
  warning: 'bg-warning-container text-on-warning-container border border-warning',
  error: 'bg-error-container text-on-error-container border border-error',
  neutral: 'bg-surface-container-high text-on-surface-variant border border-outline-variant',
}

export function Badge({ children, tone = 'neutral', dot = false, className = '' }: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-label text-label-sm font-semibold uppercase tracking-wider ${tones[tone]} ${className}`}
    >
      {dot && (
        <span
          className={`size-1.5 rounded-full bg-current ${tone === 'live' ? 'motion-safe:animate-pulse' : ''}`}
          aria-hidden
        />
      )}
      {children}
    </span>
  )
}

/** Pulsing-dot LIVE indicator used on scoreboards and the nav. */
export function LiveBadge({ label = 'LIVE', className = '' }: { label?: string; className?: string }) {
  return (
    <Badge tone="live" dot className={className}>
      {label}
    </Badge>
  )
}

/**
 * Marks content as SIMULATED demo data — visually distinct from the LIVE
 * status badge so simulated ball-by-ball events are never mistaken for
 * real cricket. Keyed off the match id, never team names or status.
 */
export function SimulatedBadge({ className = '' }: { className?: string }) {
  return (
    <Badge tone="warning" className={className}>
      Simulated
    </Badge>
  )
}
