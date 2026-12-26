// Groq Cloud chat-completions client (OpenAI-compatible API).
//
// Endpoint: POST https://api.groq.com/openai/v1/chat/completions
// Auth:     Authorization: Bearer <GROQ_API_KEY> — server-side only.
//
// Guarantees:
//  - The API key is sent only in the Authorization header. It is never
//    logged, never placed in URLs, and never included in error messages.
//  - Provider-specific request formatting lives here; callers supply a
//    system prompt and user content and receive the raw assistant text.
//  - Structured output uses Groq's OpenAI-compatible response_format
//    (json_object / json_schema); callers still validate the parsed
//    result themselves — the provider is never trusted.
//  - All failures throw AiProviderError with a classified kind so the
//    fallback layer can log and apply its policy.
//  - Bounded by a per-call timeout; no retries (the fallback chain is the
//    retry mechanism — at most one attempt per configured provider).

import { env } from '../../config/env.js'
import { AiProviderError, aiKindForStatus, aiKindForThrown } from './errors.js'

export const GROQ_CHAT_COMPLETIONS_URL = 'https://api.groq.com/openai/v1/chat/completions'

export interface GroqCompletionOptions {
  apiKey: string
  model?: string
  timeoutMs: number
  temperature?: number
  maxTokens?: number
  /** Ask the model for a JSON object (Groq JSON mode). */
  jsonMode?: boolean
  /** Optional system message; the user content always carries the data. */
  system?: string
  /** User-role content — prompts wrap untrusted data in tags upstream. */
  user: string
}

/**
 * Run one Groq chat completion and return the assistant's text content.
 * Throws AiProviderError on transport, HTTP or malformed-response failure.
 */
export async function groqChatCompletion(
  options: GroqCompletionOptions,
): Promise<string> {
  const model = options.model ?? env.GROQ_MODEL

  const messages: Array<{ role: 'system' | 'user'; content: string }> = []
  if (options.system) messages.push({ role: 'system', content: options.system })
  messages.push({ role: 'user', content: options.user })

  const body: Record<string, unknown> = {
    model,
    messages,
    temperature: options.temperature ?? 0.2,
    max_tokens: options.maxTokens ?? 256,
  }
  if (options.jsonMode) {
    body.response_format = { type: 'json_object' }
  }

  let res: Response
  try {
    res = await fetch(GROQ_CHAT_COMPLETIONS_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${options.apiKey}`,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(options.timeoutMs),
    })
  } catch (err) {
    throw new AiProviderError(
      `Groq request failed: ${err instanceof Error ? err.message : String(err)}`,
      aiKindForThrown(err),
    )
  }

  if (!res.ok) {
    // Never log the API key or response body (may echo request data).
    throw new AiProviderError(
      `Groq HTTP ${res.status}`,
      aiKindForStatus(res.status),
      res.status,
    )
  }

  let payload: unknown
  try {
    payload = await res.json()
  } catch {
    throw new AiProviderError('Groq returned invalid JSON', 'invalid_output')
  }

  const content = (
    payload as {
      choices?: Array<{ message?: { content?: unknown } }>
    }
  ).choices?.[0]?.message?.content
  if (typeof content !== 'string' || !content.trim()) {
    throw new AiProviderError('Groq returned no content', 'invalid_output')
  }
  return content
}
