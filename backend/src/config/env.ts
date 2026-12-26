import 'dotenv/config'
import { z } from 'zod'

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(32),
  JWT_EXPIRES_IN: z.string().default('15m'),
  JWT_REFRESH_SECRET: z.string().min(32),
  JWT_REFRESH_EXPIRES_IN: z.string().default('7d'),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  WS_PORT: z.coerce.number().int().positive().default(4001),
  GEMINI_API_KEY: z.string().min(1).optional(),
  GEMINI_MODEL: z.string().default('gemini-3.8-flash'),
  // Groq fallback provider (OpenAI-compatible API). Server-side only —
  // used when Gemini fails for chat moderation, Ask the Match and ball
  // commentary. Leave unset to run Gemini-only (or disabled when both
  // keys are absent).
  GROQ_API_KEY: z.string().min(1).optional(),
  GROQ_MODEL: z.string().default('qwen/qwen3.8-27b'),
  // CricketData provider (cricapi.com) — server-side only, never exposed
  // to the frontend. CRICKETDATA_ENABLED=false disables all provider
  // polling/ingestion while leaving read endpoints serving last-good data.
  CRICKETDATA_API_KEY: z.string().min(1).optional(),
  CRICKETDATA_BASE_URL: z.string().url().default('https://api.cricapi.com/v1'),
  CRICKETDATA_ENABLED: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  // Discovery (/matches) interval — conservative default for free-tier plans.
  CRICKETDATA_POLL_INTERVAL_MS: z.coerce.number().int().min(15000).default(900000),
  // Score-summary (/cricScore) interval — independent of discovery.
  CRICKETDATA_SCORE_SUMMARY_INTERVAL_MS: z.coerce
    .number()
    .int()
    .min(15000)
    .default(120000),
  // Per-live-match /match_info interval.
  CRICKETDATA_SCORECARD_INTERVAL_MS: z.coerce
    .number()
    .int()
    .min(15000)
    .default(300000),
  // Max detailed scorecard fetches per scorecard cycle.
  CRICKETDATA_MAX_SCORECARDS_PER_CYCLE: z.coerce.number().int().min(1).max(20).default(2),
  // Global daily request budget across ALL provider endpoints. When reached,
  // nonessential requests stop until the next UTC day. Set to your plan's
  // actual quota — 100 is a conservative free-tier assumption, NOT confirmed.
  CRICKETDATA_DAILY_BUDGET: z.coerce.number().int().min(1).default(100),
  CRICKETDATA_TIMEOUT_MS: z.coerce.number().int().min(1000).default(8000),
  CRICKETDATA_CACHE_TTL_MS: z.coerce.number().int().min(0).default(10000),
  CRICKETDATA_MAX_RETRIES: z.coerce.number().int().min(0).max(5).default(2),
  // Web Push (VAPID) for wicket alerts. All three must be set to enable
  // push; when unset the feature is disabled and subscribe returns 503.
  // VAPID_PRIVATE_KEY must never reach the frontend.
  VAPID_PUBLIC_KEY: z.string().min(1).optional(),
  VAPID_PRIVATE_KEY: z.string().min(1).optional(),
  VAPID_SUBJECT: z.string().default('mailto:admin@krikbuzz.live'),
})

export type Env = z.infer<typeof envSchema>

function loadEnv(): Env {
  const parsed = envSchema.safeParse(process.env)
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `  - ${i.path.join('.')}: ${i.message}`)
      .join('\n')
    throw new Error(`Invalid environment configuration:\n${issues}`)
  }
  return parsed.data
}

export const env = loadEnv()

export const corsOrigins = env.CORS_ORIGIN.split(',')
  .map((o) => o.trim())
  .filter(Boolean)
