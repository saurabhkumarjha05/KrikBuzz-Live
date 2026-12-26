// App-layer offline cache for the live scorecard.
//
// The service worker deliberately never caches /api/* (live data must not
// go stale silently). Instead the app explicitly snapshots the last
// successful scorecard payload per match and serves it — clearly marked —
// when the network is unavailable. Mutations are never cached or replayed.

const KEY_PREFIX = 'kb:scorecard:'

export interface CachedScorecard {
  summary: unknown
  balls: unknown[]
  savedAt: number
}

export function cacheScorecard(matchId: string, summary: unknown, balls: unknown[]): void {
  try {
    const data: CachedScorecard = { summary, balls: balls.slice(-200), savedAt: Date.now() }
    localStorage.setItem(KEY_PREFIX + matchId, JSON.stringify(data))
  } catch {
    /* storage full or unavailable — offline cache is best-effort */
  }
}

export function getCachedScorecard(matchId: string): CachedScorecard | null {
  try {
    const raw = localStorage.getItem(KEY_PREFIX + matchId)
    if (!raw) return null
    const parsed = JSON.parse(raw) as CachedScorecard
    if (!parsed || typeof parsed.savedAt !== 'number') return null
    return parsed
  } catch {
    return null
  }
}

export function clearCachedScorecard(matchId: string): void {
  try {
    localStorage.removeItem(KEY_PREFIX + matchId)
  } catch {
    /* ignore */
  }
}
