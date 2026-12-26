// AI provider fallback tests — Gemini primary, Groq Cloud fallback.
//
// All provider HTTP is stubbed via globalThis.fetch routed by URL host.
// Dummy keys only; no real API quota is consumed. GEMINI_API_KEY and
// GROQ_API_KEY are set before module import so the resolvers build the
// full fallback chain.
process.env.GEMINI_API_KEY = 'test-gemini-key'
process.env.GROQ_API_KEY = 'test-groq-key'

import { describe, expect, it, vi, afterAll } from 'vitest'

const { getModerator, ModerationUnavailableError } = await import(
  '../src/modules/chat/moderation.js'
)
const { getAskMatchProvider, AskMatchUnavailableError } = await import(
  '../src/modules/ask/askProvider.js'
)
const {
  getCommentaryProvider,
  CommentaryUnavailableError,
} = await import('../src/modules/commentary/commentaryProvider.js')
const { generateCommentaryForBall } = await import(
  '../src/modules/commentary/commentaryService.js'
)
import { classifyQuestion } from '../src/modules/ask/askService.js'
import { DeliveryKind } from '../src/generated/prisma/enums.js'
import type { Ball, PrismaClient } from '../src/generated/prisma/client.js'

const RUN = Date.now()
const MATCH_ID = `test-aifb-${RUN}`
const log = () => {}

const GEMINI_HOST = 'generativelanguage.googleapis.com'
const GROQ_HOST = 'api.groq.com'

// --- fetch stub helpers -----------------------------------------------------

type FetchImpl = (url: string) => Promise<unknown>

function geminiOk(text: string) {
  return {
    ok: true,
    status: 200,
    json: async () => ({ candidates: [{ content: { parts: [{ text }] } }] }),
  }
}

function groqOk(text: string) {
  return {
    ok: true,
    status: 200,
    json: async () => ({ choices: [{ message: { content: text } }] }),
  }
}

function httpError(status: number) {
  return { ok: false, status, json: async () => ({}) }
}

/** Install a fetch stub; `impl` receives the request URL string. */
function stubFetch(impl: FetchImpl) {
  const calls: string[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: unknown) => {
      const url = String(input)
      calls.push(url)
      return impl(url) as Response
    }),
  )
  return calls
}

const isGemini = (url: string) => url.includes(GEMINI_HOST)
const isGroq = (url: string) => url.includes(GROQ_HOST)

function fakeBall(overrides: Partial<Ball> = {}): Ball {
  return {
    id: 'ball-1',
    matchId: MATCH_ID,
    seq: 1,
    innings: 1,
    over: 0,
    ballInOver: 1,
    batter: 'R. Sharma',
    bowler: 'P. Cummins',
    runs: 4,
    extras: 0,
    wickets: 0,
    deliveryKind: DeliveryKind.NORMAL,
    bowledAt: new Date(),
    ...overrides,
  } as Ball
}

// This suite is fully offline: commentary persistence is exercised through
// an injected fake Prisma client (the service accepts `prisma` as a dep),
// so provider-fallback behavior never depends on Neon availability. Real
// PostgreSQL persistence remains covered by commentary.test.ts.

/** Minimal in-memory stand-in for the commentary queries the service uses. */
function fakePrismaClient(order?: string[]) {
  const rows = new Map<string, { id: string; ballId: string; matchId: string; text: string; createdAt: Date }>()
  const client = {
    commentary: {
      findUnique: async ({ where }: { where: { ballId: string } }) =>
        rows.get(where.ballId) ?? null,
      create: async ({
        data,
      }: {
        data: { ballId: string; matchId: string; text: string }
      }) => {
        order?.push('persist')
        const row = {
          id: `com-${data.ballId}-${rows.size}`,
          createdAt: new Date(),
          ...data,
        }
        rows.set(data.ballId, row)
        return row
      },
    },
  }
  return { client: client as unknown as PrismaClient, rows }
}

afterAll(() => {
  vi.unstubAllGlobals()
})

describe('fallback orchestration (all three features share the chain)', () => {
  it('Gemini success does not call Groq', async () => {
    const calls = stubFetch(async (url) =>
      isGemini(url) ? geminiOk(JSON.stringify({ approved: true })) : groqOk('{}'),
    )
    const result = await getModerator().moderate('what a catch!')
    expect(result.approved).toBe(true)
    expect(calls).toHaveLength(1)
    expect(isGemini(calls[0])).toBe(true)
    vi.unstubAllGlobals()
  })

  it.each([429, 500, 503])(
    'Gemini HTTP %i triggers Groq Cloud fallback and returns the Groq result',
    async (status) => {
      const calls = stubFetch(async (url) =>
        isGemini(url)
          ? httpError(status)
          : groqOk(JSON.stringify({ approved: false, reason: 'spam' })),
      )
      const result = await getModerator().moderate('buy followers now')
      expect(result).toEqual({ approved: false, reason: 'spam' })
      expect(calls).toHaveLength(2)
      expect(isGemini(calls[0])).toBe(true)
      expect(isGroq(calls[1])).toBe(true)
      vi.unstubAllGlobals()
    },
  )

  it('Gemini timeout triggers Groq Cloud fallback', async () => {
    const timeoutErr = Object.assign(new Error('timed out'), { name: 'TimeoutError' })
    const calls = stubFetch(async (url) => {
      if (isGemini(url)) throw timeoutErr
      return groqOk('Boundary! What a shot.')
    })
    const provider = getCommentaryProvider()
    expect(provider).not.toBeNull()
    await expect(provider!.generate(fakeBall())).resolves.toBe('Boundary! What a shot.')
    expect(calls.some(isGemini)).toBe(true)
    expect(calls.some(isGroq)).toBe(true)
    vi.unstubAllGlobals()
  })

  it('Gemini auth failure (401) falls back to Groq per documented policy', async () => {
    const calls = stubFetch(async (url) =>
      isGemini(url) ? httpError(401) : groqOk('Four runs.'),
    )
    const provider = getAskMatchProvider()
    expect(provider).not.toBeNull()
    await expect(provider!.answer('what is the score?', {})).resolves.toBe('Four runs.')
    expect(calls).toHaveLength(2)
    vi.unstubAllGlobals()
  })

  it('Groq success returns a validated moderation verdict', async () => {
    stubFetch(async (url) =>
      isGemini(url) ? httpError(429) : groqOk(JSON.stringify({ approved: true })),
    )
    await expect(getModerator().moderate('nice batting')).resolves.toEqual({
      approved: true,
      reason: undefined,
    })
    vi.unstubAllGlobals()
  })

  it('both providers failing preserves the feature error contract', async () => {
    stubFetch(async () => httpError(500))

    await expect(getModerator().moderate('hello')).rejects.toBeInstanceOf(
      ModerationUnavailableError,
    )
    const ask = getAskMatchProvider()
    await expect(ask!.answer('q', {})).rejects.toBeInstanceOf(AskMatchUnavailableError)
    const com = getCommentaryProvider()
    await expect(com!.generate(fakeBall())).rejects.toBeInstanceOf(
      CommentaryUnavailableError,
    )
    vi.unstubAllGlobals()
  })

  it('the surfaced error is the last provider’s (Groq) failure', async () => {
    stubFetch(async (url) =>
      isGemini(url) ? httpError(429) : httpError(401),
    )
    await expect(getModerator().moderate('hello')).rejects.toThrow(/Groq HTTP 401/)
    vi.unstubAllGlobals()
  })

  it('invalid moderation JSON never approves — Gemini garbage falls back, Groq garbage throws', async () => {
    // Gemini returns non-JSON → invalid_output → Groq also returns non-JSON.
    stubFetch(async (url) =>
      isGemini(url) ? geminiOk('this is not json') : groqOk('still not json'),
    )
    await expect(getModerator().moderate('toxic message')).rejects.toBeInstanceOf(
      ModerationUnavailableError,
    )
    vi.unstubAllGlobals()

    // Gemini garbage → Groq valid verdict still approves/rejects correctly.
    stubFetch(async (url) =>
      isGemini(url)
        ? geminiOk('garbage')
        : groqOk(JSON.stringify({ approved: false, reason: 'blocked' })),
    )
    await expect(getModerator().moderate('toxic message')).resolves.toEqual({
      approved: false,
      reason: 'blocked',
    })
    vi.unstubAllGlobals()
  })

  it('provider errors never contain API keys', async () => {
    stubFetch(async () => httpError(401))
    for (const fn of [
      () => getModerator().moderate('hello'),
      () => getAskMatchProvider()!.answer('q', {}),
      () => getCommentaryProvider()!.generate(fakeBall()),
    ]) {
      try {
        await fn()
        expect.unreachable('should have thrown')
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        expect(msg).not.toContain('test-gemini-key')
        expect(msg).not.toContain('test-groq-key')
      }
    }
    vi.unstubAllGlobals()
  })
})

describe('feature-level guarantees', () => {
  it('deterministic Ask intents never reach a provider', async () => {
    const calls = stubFetch(async () => {
      throw new Error('provider must not be called')
    })
    // Score/overs/run-rate intents resolve without any provider — proven
    // end-to-end by ask.test.ts; here we assert classification stays local.
    expect(classifyQuestion('what is the score?')).toEqual({ kind: 'score' })
    expect(classifyQuestion('how many overs bowled?')).toEqual({ kind: 'oversProgress' })
    expect(calls).toHaveLength(0)
    vi.unstubAllGlobals()
  })

  it('commentary fallback persists a validated row and broadcasts after commit', async () => {
    const ball = fakeBall({ id: 'ball-fb-1', seq: 900001, runs: 6 })
    const order: string[] = []
    const { client, rows } = fakePrismaClient(order)
    const broadcasts: string[] = []

    stubFetch(async (url) =>
      isGemini(url) ? httpError(503) : groqOk('Massive six into the stands!'),
    )
    const provider = getCommentaryProvider()
    const result = await generateCommentaryForBall(ball, {
      prisma: client,
      provider,
      broadcast: (_m, c) => {
        order.push('broadcast')
        broadcasts.push(c.text)
      },
      log,
    })

    expect(result).not.toBeNull()
    expect(result!.text).toBe('Massive six into the stands!')
    expect(rows.get(ball.id)!.text).toBe('Massive six into the stands!')
    // Broadcast happens only after the row is persisted.
    expect(order).toEqual(['persist', 'broadcast'])
    expect(broadcasts).toEqual(['Massive six into the stands!'])
    vi.unstubAllGlobals()
  })

  it('when both providers fail, commentary is skipped safely (null, no row)', async () => {
    const ball = fakeBall({ id: 'ball-fb-2', seq: 900002, runs: 1 })
    const { client, rows } = fakePrismaClient()
    stubFetch(async () => httpError(500))
    const result = await generateCommentaryForBall(ball, {
      prisma: client,
      provider: getCommentaryProvider(),
      log,
    })
    expect(result).toBeNull()
    expect(rows.size).toBe(0)
    vi.unstubAllGlobals()
  })
})
