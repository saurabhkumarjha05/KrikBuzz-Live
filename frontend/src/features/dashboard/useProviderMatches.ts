import { useCallback, useEffect, useRef, useState } from 'react'
import { getProviderMatches } from '../../services/provider'
import type { ProviderMatchListItem } from '../../types/provider'

const POLL_INTERVAL_MS = 30_000

/**
 * Polls the provider-matches read API. Keeps last-good data on transient
 * failures — matches may be stale-flagged by the backend, which is the
 * honest signal rather than an empty screen.
 */
export function useProviderMatches() {
  const [matches, setMatches] = useState<ProviderMatchListItem[] | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const mounted = useRef(true)

  const load = useCallback(async () => {
    try {
      const data = await getProviderMatches()
      if (!mounted.current) return
      setMatches(data)
      setError(null)
    } catch (err) {
      if (!mounted.current) return
      setError(err instanceof Error ? err.message : 'Failed to load real matches')
    } finally {
      if (mounted.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    mounted.current = true
    // Defer the first fetch so setState never runs synchronously in the effect.
    const kickoff = setTimeout(() => void load(), 0)
    const timer = setInterval(() => void load(), POLL_INTERVAL_MS)
    return () => {
      mounted.current = false
      clearTimeout(kickoff)
      clearInterval(timer)
    }
  }, [load])

  return { matches, loading, error, reload: load }
}
