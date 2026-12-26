import { useState } from 'react'
import { Loader2 } from 'lucide-react'

interface LoadingStateProps {
  label?: string
  className?: string
}

/** Centered branded loader — plays the short loading.webm loop when it can,
 *  falls back to the spinner on any video error. No artificial delays:
 *  visibility is purely driven by the caller's loading state. */
export function LoadingState({ label = 'Loading…', className = '' }: LoadingStateProps) {
  const [videoFailed, setVideoFailed] = useState(false)

  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex items-center justify-center gap-3 py-gutter-xl ${className}`}
    >
      {videoFailed ? (
        <Loader2 className="size-5 animate-spin text-tertiary" aria-hidden />
      ) : (
        <video
          src="/loading.webm"
          autoPlay
          muted
          loop
          playsInline
          onError={() => setVideoFailed(true)}
          className="size-10 object-contain"
          aria-hidden
        />
      )}
      <span className="font-body text-body-sm text-on-surface-variant">{label}</span>
    </div>
  )
}
