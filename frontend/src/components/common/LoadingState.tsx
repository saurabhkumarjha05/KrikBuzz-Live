import { Loader2 } from 'lucide-react'

interface LoadingStateProps {
  label?: string
  className?: string
}

/** Centered spinner + label for async regions (matches the Ask-AI loading motif). */
export function LoadingState({ label = 'Loading…', className = '' }: LoadingStateProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex items-center justify-center gap-3 py-gutter-xl ${className}`}
    >
      <Loader2 className="size-5 animate-spin text-tertiary" aria-hidden />
      <span className="font-body text-body-sm text-on-surface-variant">{label}</span>
    </div>
  )
}
