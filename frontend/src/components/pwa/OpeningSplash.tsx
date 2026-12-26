import { useEffect, useRef, useState } from 'react'

const SEEN_KEY = 'kb:intro-seen'
const MAX_MS = 6000 // hard cap so the intro can never trap the user

function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** Branded opening splash — shown once per browser session on first load.
 *  Skippable, muted, inline; falls back to the static brand mark on any
 *  video failure and is bypassed entirely under reduced-motion. */
export function OpeningSplash() {
  const [phase, setPhase] = useState<'pending' | 'playing' | 'done'>(() =>
    sessionStorage.getItem(SEEN_KEY) || prefersReducedMotion() ? 'done' : 'pending',
  )
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (phase !== 'pending') return
    sessionStorage.setItem(SEEN_KEY, '1')
    setPhase('playing')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Hard cap runs whenever the splash is actually playing — including after
  // a StrictMode remount, where the mount effect above early-returns.
  useEffect(() => {
    if (phase !== 'playing') return
    timerRef.current = setTimeout(() => setPhase('done'), MAX_MS)
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current)
    }
  }, [phase])

  if (phase !== 'playing') return null

  const dismiss = () => {
    if (timerRef.current) clearTimeout(timerRef.current)
    setPhase('done')
  }

  return (
    <div
      role="dialog"
      aria-label="Krikbuzz Live intro"
      className="fixed inset-0 z-[100] flex items-center justify-center bg-background"
    >
      <video
        src="/opening.webm"
        autoPlay
        muted
        playsInline
        onEnded={dismiss}
        onError={dismiss}
        className="h-full w-full object-contain"
        aria-hidden
      />
      <button
        onClick={dismiss}
        className="absolute bottom-6 right-6 rounded-full border border-outline-variant bg-surface-container-lowest px-5 py-2 font-body text-body-sm font-semibold text-on-surface shadow-card"
      >
        Skip intro
      </button>
      {/* Brand backdrop behind the video — also the visual fallback if the
          video element renders nothing (onError dismisses the splash). */}
      <div className="pointer-events-none absolute inset-0 -z-10 flex items-center justify-center bg-background">
        <img
          src="/Bat%26Ball_Krikbuzz.png"
          alt=""
          className="max-h-[40vh] max-w-[80vw] object-contain opacity-40"
        />
      </div>
    </div>
  )
}
