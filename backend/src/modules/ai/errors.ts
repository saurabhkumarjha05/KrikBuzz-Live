// Shared AI provider error classification.
//
// Every AI provider (Gemini, Groq Cloud, future) reports failures through
// AiProviderError.kind so callers can log precisely and apply a documented
// fallback policy. Feature-specific error types (ModerationUnavailableError,
// AskMatchUnavailableError, CommentaryUnavailableError) extend this class,
// preserving their existing contracts while carrying the classification.

export type AiErrorKind =
  | 'rate_limit' // HTTP 429
  | 'server_error' // HTTP 5xx
  | 'network' // DNS/TCP/fetch failure
  | 'timeout' // request aborted by timeout
  | 'auth' // HTTP 401/403 — bad or missing credentials
  | 'invalid_model' // HTTP 404 — unknown model id
  | 'invalid_request' // other HTTP 4xx — malformed request
  | 'invalid_output' // provider responded but output failed validation
  | 'unknown'

export class AiProviderError extends Error {
  readonly kind: AiErrorKind
  readonly status?: number

  constructor(message: string, kind: AiErrorKind = 'unknown', status?: number) {
    super(message)
    this.kind = kind
    this.status = status
  }
}

/** Map an HTTP status to an error kind. */
export function aiKindForStatus(status: number): AiErrorKind {
  if (status === 429) return 'rate_limit'
  if (status === 401 || status === 403) return 'auth'
  if (status === 404) return 'invalid_model'
  if (status >= 500) return 'server_error'
  if (status >= 400) return 'invalid_request'
  return 'unknown'
}

/** Classify a thrown fetch/transport error (timeout vs generic network). */
export function aiKindForThrown(err: unknown): AiErrorKind {
  if (err instanceof AiProviderError) return err.kind
  const name = (err as { name?: string } | null)?.name
  if (name === 'TimeoutError' || name === 'AbortError') return 'timeout'
  return 'network'
}

/** Kind of an arbitrary caught error — safe for logging/fallback decisions. */
export function aiErrorKind(err: unknown): AiErrorKind {
  return err instanceof AiProviderError ? err.kind : 'unknown'
}

/**
 * One-line, secret-free description of a provider failure for logs:
 * "rate_limit (HTTP 429)". Never includes API keys or response bodies.
 */
export function describeAiError(err: unknown): string {
  if (err instanceof AiProviderError) {
    return err.status !== undefined
      ? `${err.kind} (HTTP ${err.status})`
      : err.kind
  }
  return aiKindForThrown(err)
}
