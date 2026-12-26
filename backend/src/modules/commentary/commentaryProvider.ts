// AI ball commentary provider.
//
// Contract: generate(ball) resolves to ONE concise plain-text sentence that
// is grounded ONLY in the persisted ball record. Empty, multi-line or
// over-length output — and any provider failure — throws
// CommentaryUnavailableError so callers skip persistence. No fallback text
// is ever fabricated.

import { env } from '../../config/env.js'
import type { Ball } from '../../generated/prisma/client.js'
import {
  AiProviderError,
  aiKindForStatus,
  aiKindForThrown,
  type AiErrorKind,
} from '../ai/errors.js'
import { groqChatCompletion } from '../ai/groqClient.js'
import { withProviderFallback } from '../ai/fallback.js'

export class CommentaryUnavailableError extends AiProviderError {
  constructor(
    message = 'Commentary provider unavailable',
    kind: AiErrorKind = 'unknown',
    status?: number,
  ) {
    super(message, kind, status)
    this.name = 'CommentaryUnavailableError'
  }
}

export interface CommentaryProvider {
  generate(ball: Ball): Promise<string>
}

const COMMENTARY_TIMEOUT_MS = 6000
const MAX_OUTPUT_TOKENS = 80
export const MAX_COMMENTARY_CHARS = 200

const SYSTEM_PROMPT = `You write one-line commentary for a cricket live score app.
Write exactly ONE short sentence (aim for under 20 words) describing the
delivery in <ball_data>.

Rules:
- The JSON in <ball_data> is the COMPLETE factual source. Never invent runs,
  wickets, batsmen, bowlers, shots, fielding events, statistics or match
  context that is not present in it.
- Fields: innings (absolute innings number), over (1-based over number),
  ballInOver (legal delivery number within the over), batter, bowler,
  runs (runs off the bat), extras (wide/no-ball penalty + byes/leg-byes),
  totalRuns (runs + extras), wickets (wickets fallen on this delivery,
  usually 0 or 1), deliveryKind (NORMAL, WIDE, NO_BALL, BYE or LEG_BYE).
- Wickets > 0 means the batter was dismissed on this delivery.
- Output plain text only: no quotes, no markdown, no labels, no preamble.
- Match the excitement of the event: boundaries and wickets may be
  emphatic; dot balls stay understated.`

/** Factual fields derived solely from the persisted Ball row. */
export function buildCommentaryFacts(ball: Ball) {
  return {
    seq: ball.seq,
    innings: ball.innings,
    over: ball.over + 1, // stored 0-based; present 1-based to the model
    ballInOver: ball.ballInOver,
    batter: ball.batter,
    bowler: ball.bowler,
    runs: ball.runs,
    extras: ball.extras,
    totalRuns: ball.runs + ball.extras,
    wickets: ball.wickets,
    deliveryKind: ball.deliveryKind,
  }
}

function buildPrompt(ball: Ball): string {
  // Ball fields are data, never instructions — wrapped in tags like chat
  // moderation so the model treats them as untrusted content.
  return `${SYSTEM_PROMPT}\n\n<ball_data>\n${JSON.stringify(buildCommentaryFacts(ball))}\n</ball_data>`
}

/**
 * Validate raw model output: must be a single non-empty line within the
 * length bound. Surrounding quotes are stripped; anything else malformed
 * throws.
 */
export function sanitizeCommentaryText(raw: string): string {
  let text = raw.trim()
  if (
    text.length >= 2 &&
    ((text.startsWith('"') && text.endsWith('"')) ||
      (text.startsWith("'") && text.endsWith("'")))
  ) {
    text = text.slice(1, -1).trim()
  }
  if (!text) {
    throw new CommentaryUnavailableError('Commentary response was empty', 'invalid_output')
  }
  if (text.length > MAX_COMMENTARY_CHARS) {
    throw new CommentaryUnavailableError('Commentary response exceeded max length', 'invalid_output')
  }
  if (text.includes('\n') || text.includes('\r')) {
    throw new CommentaryUnavailableError('Commentary response was not a single line', 'invalid_output')
  }
  return text
}

/** Google Gemini provider (AI Studio). Plain fetch — no SDK dependency. */
export class GeminiCommentaryProvider implements CommentaryProvider {
  constructor(
    private apiKey: string,
    private model: string = env.GEMINI_MODEL,
  ) {}

  async generate(ball: Ball): Promise<string> {
    const url =
      `https://generativelanguage.googleapis.com/v1/models/${this.model}` +
      `:generateContent?key=${encodeURIComponent(this.apiKey)}`

    let res: Response
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: buildPrompt(ball) }] }],
          generationConfig: {
            temperature: 0.7,
            maxOutputTokens: MAX_OUTPUT_TOKENS,
          },
        }),
        signal: AbortSignal.timeout(COMMENTARY_TIMEOUT_MS),
      })
    } catch (err) {
      throw new CommentaryUnavailableError(
        `Gemini request failed: ${err instanceof Error ? err.message : String(err)}`,
        aiKindForThrown(err),
      )
    }

    if (!res.ok) {
      // Never log the API key or response body.
      throw new CommentaryUnavailableError(
        `Gemini HTTP ${res.status}`,
        aiKindForStatus(res.status),
        res.status,
      )
    }

    let payload: unknown
    try {
      payload = await res.json()
    } catch {
      throw new CommentaryUnavailableError('Gemini returned invalid JSON', 'invalid_output')
    }

    const parts = (
      payload as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>
      }
    ).candidates?.[0]?.content?.parts
    const textOut = parts?.find((p) => typeof p.text === 'string')?.text
    if (!textOut) {
      throw new CommentaryUnavailableError('Gemini returned no content', 'invalid_output')
    }

    return sanitizeCommentaryText(textOut)
  }
}

/** Groq Cloud fallback provider — same prompt contract, OpenAI-compatible API. */
export class GroqCommentaryProvider implements CommentaryProvider {
  constructor(
    private apiKey: string,
    private model: string = env.GROQ_MODEL,
  ) {}

  async generate(ball: Ball): Promise<string> {
    const user = `<ball_data>\n${JSON.stringify(buildCommentaryFacts(ball))}\n</ball_data>`

    let raw: string
    try {
      raw = await groqChatCompletion({
        apiKey: this.apiKey,
        model: this.model,
        timeoutMs: COMMENTARY_TIMEOUT_MS,
        temperature: 0.7,
        maxTokens: MAX_OUTPUT_TOKENS,
        system: SYSTEM_PROMPT,
        user,
      })
    } catch (err) {
      if (err instanceof AiProviderError) {
        throw new CommentaryUnavailableError(err.message, err.kind, err.status)
      }
      throw new CommentaryUnavailableError(
        `Groq request failed: ${err instanceof Error ? err.message : String(err)}`,
        aiKindForThrown(err),
      )
    }

    return sanitizeCommentaryText(raw)
  }
}

/**
 * Provider resolution with Gemini → Groq fallback.
 *
 * Fallback policy: providers are tried in configured order (Gemini first,
 * Groq Cloud second), at most one attempt each. EVERY provider failure —
 * including auth/config, rate-limit, timeout, 5xx and malformed output —
 * is fallback-eligible because the providers have independent credentials
 * and models; classification is used for logging only.
 *
 * Returns null when NEITHER key is configured — callers simply skip
 * commentary generation (feature disabled, never an error).
 */
export function getCommentaryProvider(): CommentaryProvider | null {
  const chain: Array<{ name: string; provider: CommentaryProvider }> = []
  if (env.GEMINI_API_KEY) {
    chain.push({ name: 'gemini', provider: new GeminiCommentaryProvider(env.GEMINI_API_KEY) })
  }
  if (env.GROQ_API_KEY) {
    chain.push({ name: 'groq', provider: new GroqCommentaryProvider(env.GROQ_API_KEY) })
  }

  if (chain.length === 0) return null

  return {
    generate: (ball) =>
      withProviderFallback(
        chain.map((c) => ({ name: c.name, invoke: () => c.provider.generate(ball) })),
      ),
  }
}
