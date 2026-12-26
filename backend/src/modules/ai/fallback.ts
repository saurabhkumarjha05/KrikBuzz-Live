// Provider fallback orchestration for AI features.
//
// Fallback policy (documented, bounded):
//  - Providers are tried strictly in configured order — Gemini first,
//    Groq Cloud second. At most one attempt per provider: no retries, no
//    retry storms.
//  - EVERY provider failure is fallback-eligible. The providers have
//    independent credentials, models and infrastructure, so a Gemini
//    auth/quota/timeout/invalid-output failure says nothing about Groq's
//    ability to serve the same request. Classification (errors.ts) is
//    used for logging and observability, not to suppress fallback.
//  - If all configured providers fail, the LAST provider's error is
//    rethrown so the feature layer maps it to its existing error type —
//    preserving the current failure contract (503 / skip / fail-closed).
//  - Fail-closed features (chat moderation) are unaffected: a thrown
//    error still means "unavailable", never an approval.

import { describeAiError } from './errors.js'

export interface NamedProviderCall<T> {
  /** Provider label for logs, e.g. "gemini" or "groq". */
  name: string
  invoke: () => Promise<T>
}

/**
 * Invoke providers in order; return the first successful result.
 * Throws the last encountered error when every provider fails.
 */
export async function withProviderFallback<T>(
  providers: NamedProviderCall<T>[],
  log?: (msg: string) => void,
): Promise<T> {
  if (providers.length === 0) {
    throw new Error('withProviderFallback called with no providers')
  }

  let lastErr: unknown
  for (let i = 0; i < providers.length; i++) {
    const p = providers[i]
    try {
      return await p.invoke()
    } catch (err) {
      lastErr = err
      const remaining = providers.length - i - 1
      log?.(
        `ai provider "${p.name}" failed: ${describeAiError(err)}` +
          (remaining > 0 ? ` — falling back (${remaining} remaining)` : ''),
      )
    }
  }
  throw lastErr
}
