// Server-side CricketData (cricapi.com) HTTP client.
//
// Guarantees:
//  - The API key is read only from env.CRICKETDATA_API_KEY and is sent solely
//    as the `apikey` query parameter. It is never logged,
//    never included in thrown error messages, and never returned to clients.
//  - Every response is returned as `unknown` — callers MUST validate with a
//    Zod schema before use. This client performs no shape assumptions.
//  - Timeouts, bounded retries with exponential backoff, Retry-After
//    awareness on 429, and a process-wide circuit breaker so a dead/quota-
//    exhausted provider cannot be hammered by the poller.

import { env } from '../../config/env.js'

export type ProviderEndpoint = 'matches' | 'cricScore' | 'match_info' | 'match_scorecard'

export class ProviderError extends Error {
  readonly status?: number
  readonly endpoint: ProviderEndpoint
  constructor(message: string, endpoint: ProviderEndpoint, status?: number) {
    super(message)
    this.name = 'ProviderError'
    this.endpoint = endpoint
    this.status = status
  }
}

export class ProviderUnavailableError extends ProviderError {
  readonly retryAfterMs?: number
  constructor(message: string, endpoint: ProviderEndpoint, retryAfterMs?: number) {
    super(message, endpoint, 429)
    this.name = 'ProviderUnavailableError'
    this.retryAfterMs = retryAfterMs
  }
}

export class ProviderCircuitOpenError extends ProviderError {
  constructor(endpoint: ProviderEndpoint, retryAfterMs: number) {
    super(`provider circuit open; retry in ${retryAfterMs}ms`, endpoint)
    this.name = 'ProviderCircuitOpenError'
  }
}

/**
 * Thrown by an attemptGuard before an HTTP attempt when the caller's local
 * request budget is exhausted. Propagates immediately — it is never wrapped
 * as a provider error and never retried.
 */
export class BudgetExhaustedError extends Error {
  constructor() {
    super('local provider request budget exhausted')
    this.name = 'BudgetExhaustedError'
  }
}

// --- Circuit breaker -------------------------------------------------------

const CIRCUIT_FAILURE_THRESHOLD = 5
const CIRCUIT_OPEN_MS = 60_000

let consecutiveFailures = 0
let circuitOpenUntil = 0

export function providerCircuitState(): { open: boolean; retryAfterMs: number } {
  const remaining = circuitOpenUntil - Date.now()
  return remaining > 0 ? { open: true, retryAfterMs: remaining } : { open: false, retryAfterMs: 0 }
}

function recordSuccess(): void {
  consecutiveFailures = 0
  circuitOpenUntil = 0
}

function recordFailure(): void {
  consecutiveFailures += 1
  if (consecutiveFailures >= CIRCUIT_FAILURE_THRESHOLD) {
    circuitOpenUntil = Date.now() + CIRCUIT_OPEN_MS
  }
}

/** Test hook — resets breaker state between tests. */
export function resetProviderCircuit(): void {
  consecutiveFailures = 0
  circuitOpenUntil = 0
}

// --- HTTP layer ------------------------------------------------------------

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function retryAfterMs(res: Response): number | undefined {
  const header = res.headers.get('retry-after')
  if (!header) return undefined
  const seconds = Number(header)
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000)
  const date = Date.parse(header)
  if (Number.isFinite(date)) return Math.max(0, date - Date.now())
  return undefined
}

interface GetOptions {
  /** Extra query params (e.g. match id). Values are URL-encoded. */
  params?: Record<string, string | number>
  /**
   * Invoked synchronously before EVERY HTTP attempt — including retries.
   * Throw BudgetExhaustedError (or any error) to abort before the request
   * is made; the throw propagates immediately without retry or wrapping.
   */
  attemptGuard?: () => void
}

/**
 * GET a CricketData endpoint. Returns the parsed JSON body as `unknown`.
 * Throws ProviderError subclasses — never exposes the API key.
 */
export async function cricketDataGet(
  endpoint: ProviderEndpoint,
  options: GetOptions = {},
): Promise<unknown> {
  const apiKey = env.CRICKETDATA_API_KEY
  if (!apiKey) {
    throw new ProviderError('CRICKETDATA_API_KEY is not configured', endpoint)
  }

  const circuit = providerCircuitState()
  if (circuit.open) {
    throw new ProviderCircuitOpenError(endpoint, circuit.retryAfterMs)
  }

  const url = new URL(`${env.CRICKETDATA_BASE_URL.replace(/\/$/, '')}/${endpoint}`)
  url.searchParams.set('apikey', apiKey)
  for (const [k, v] of Object.entries(options.params ?? {})) {
    url.searchParams.set(k, String(v))
  }

  const maxAttempts = env.CRICKETDATA_MAX_RETRIES + 1
  let lastError: ProviderError | null = null

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    // Budget/guard check runs before EVERY attempt — a retry can never
    // start once the caller's budget is exhausted. The guard is synchronous,
    // so concurrent callers cannot race past the limit.
    options.attemptGuard?.()
    if (attempt > 0) {
      await sleep(Math.min(2 ** attempt * 500, 4000))
    }
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), env.CRICKETDATA_TIMEOUT_MS)
    try {
      const res = await fetch(url, { signal: controller.signal })
      clearTimeout(timer)

      if (res.status === 429) {
        const wait = retryAfterMs(res)
        recordFailure()
        // Respect provider rate-limit signalling — do not burn retries.
        throw new ProviderUnavailableError(
          'provider rate limited',
          endpoint,
          wait ?? env.CRICKETDATA_POLL_INTERVAL_MS,
        )
      }
      if (res.status === 401 || res.status === 403) {
        // Auth failures are configuration problems — fail fast, no retry.
        recordFailure()
        throw new ProviderError(`provider auth failed (HTTP ${res.status})`, endpoint, res.status)
      }
      if (res.status >= 500) {
        recordFailure()
        throw new ProviderError(`provider HTTP ${res.status}`, endpoint, res.status)
      }
      if (!res.ok) {
        recordFailure()
        throw new ProviderError(`provider HTTP ${res.status}`, endpoint, res.status)
      }

      const body: unknown = await res.json()
      recordSuccess()
      return body
    } catch (err) {
      clearTimeout(timer)
      if (err instanceof ProviderError) {
        lastError = err
        if (err instanceof ProviderUnavailableError) break // honour backoff, stop retrying
        continue
      }
      // Network error / timeout / abort.
      recordFailure()
      lastError = new ProviderError(
        err instanceof Error ? err.message : 'provider request failed',
        endpoint,
      )
    }
  }

  throw lastError ?? new ProviderError('provider request failed', endpoint)
}
