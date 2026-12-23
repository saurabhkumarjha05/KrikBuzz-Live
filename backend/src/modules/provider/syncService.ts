// Provider sync poller — the only component that calls CricketData.
//
// Three INDEPENDENT phases, each on its own configurable interval:
//   1. DISCOVERY (/matches): broad fixture list — metadata + score[] innings.
//      Default 15 min — fixtures change slowly.
//   2. SCORE SUMMARY (/cricScore): primary live score source (t1s/t2s, ms).
//      Default 2 min.
//   3. SCORECARD (/match_info per live match): detailed innings + player
//      figures. Default 5 min PER MATCH, max MAX_SCORECARDS_PER_CYCLE per
//      cycle, least-recently-fetched first.
//
// Quota safety:
//  - Global daily request budget (CRICKETDATA_DAILY_BUDGET) shared across
//    all endpoints; EVERY HTTP attempt (including retries) consumes one
//    unit via the client's attemptGuard; exhausted → all provider calls
//    stop until next UTC day. In-memory per process (single instance).
//  - Identical merged snapshots are not re-persisted (skipIdenticalSnapshot).
//  - 429/Retry-After, bounded retries and circuit breaker live in the client.
//  - Per-match failures recorded via lastFetchError; last-good preserved.
//  - Matches are NEVER auto-completed for disappearing — reads go stale.
//  - Disabled unless CRICKETDATA_ENABLED=true AND an API key is set.

import { prisma } from '../../config/database.js'
import { env } from '../../config/env.js'
import type { PrismaClient } from '../../generated/prisma/client.js'
import {
  BudgetExhaustedError,
  cricketDataGet,
  type ProviderEndpoint,
} from './cricketdataClient.js'
import {
  cricScoreResponseSchema,
  matchesResponseSchema,
  matchInfoResponseSchema,
} from './schemas.js'
import { mapMatchesEntryToDto } from './matchesMapper.js'
import { mapCricScoreToDto } from './cricScoreMapper.js'
import { mapMatchInfoToDto } from './matchInfoMapper.js'
import { ingestProviderMatch, recordProviderFetchError } from './ingest.js'
import type { ProviderMatchDto } from './types.js'

export interface ProviderSyncDeps {
  prisma?: PrismaClient
  /** Injectable for tests — defaults to the real HTTP client. */
  fetchJson?: (
    endpoint: ProviderEndpoint,
    params?: Record<string, string | number>,
  ) => Promise<unknown>
  enabled?: boolean
  discoveryIntervalMs?: number
  scoreSummaryIntervalMs?: number
  scorecardIntervalMs?: number
  maxScorecardsPerCycle?: number
  dailyBudget?: number
  maxDiscoveryPages?: number
  log?: (msg: string) => void
}

export interface ProviderSync {
  start(): void
  stop(): void
  /** Run one full cycle of all three phases immediately (tests/admin). */
  tick(): Promise<void>
  readonly running: boolean
  /** Local request accounting for observability/tests. */
  budgetStats(): { used: number; budget: number; day: string }
}

const MAX_DISCOVERY_PAGES = 10

export function createProviderSync(deps: ProviderSyncDeps = {}): ProviderSync {
  const db = deps.prisma ?? prisma
  const enabled = deps.enabled ?? (env.CRICKETDATA_ENABLED && Boolean(env.CRICKETDATA_API_KEY))
  const discoveryMs = deps.discoveryIntervalMs ?? env.CRICKETDATA_POLL_INTERVAL_MS
  const summaryMs = deps.scoreSummaryIntervalMs ?? env.CRICKETDATA_SCORE_SUMMARY_INTERVAL_MS
  const scorecardMs = deps.scorecardIntervalMs ?? env.CRICKETDATA_SCORECARD_INTERVAL_MS
  const maxScorecards = deps.maxScorecardsPerCycle ?? env.CRICKETDATA_MAX_SCORECARDS_PER_CYCLE
  const dailyBudget = deps.dailyBudget ?? env.CRICKETDATA_DAILY_BUDGET
  const maxPages = deps.maxDiscoveryPages ?? MAX_DISCOVERY_PAGES
  const log = deps.log ?? ((m: string) => console.log('[provider-sync]', m))

  // --- daily budget (in-memory; resets at UTC midnight) ---------------------
  let budgetDay = new Date().toISOString().slice(0, 10)
  let budgetUsed = 0

  function rollBudgetDay(): void {
    const today = new Date().toISOString().slice(0, 10)
    if (today !== budgetDay) {
      budgetDay = today
      budgetUsed = 0
      log(`daily budget reset — ${dailyBudget} requests available`)
    }
  }

  /**
   * Budget accounting is per ACTUAL HTTP attempt, enforced inside
   * cricketDataGet's retry loop via attemptGuard — a failed call's retries
   * each consume one unit and a retry never starts once exhausted. The
   * check+increment is synchronous, so concurrent phases cannot race past
   * the limit. Injected fetchJson (tests) bypasses the real client and is
   * therefore not budget-accounted.
   */
  function budgetedFetch(
    endpoint: ProviderEndpoint,
    params?: Record<string, string | number>,
  ): Promise<unknown> {
    const attemptGuard = () => {
      rollBudgetDay()
      if (budgetUsed >= dailyBudget) {
        log(`budget exhausted (${budgetUsed}/${dailyBudget}) — blocking ${endpoint} attempt`)
        throw new BudgetExhaustedError()
      }
      budgetUsed += 1
      log(`provider HTTP attempt: ${endpoint} (${budgetUsed}/${dailyBudget} today)`)
    }
    if (deps.fetchJson) {
      // Test-injected transport — no real HTTP, no budget accounting.
      return deps.fetchJson(endpoint, params)
    }
    return cricketDataGet(endpoint, { params, attemptGuard })
  }

  // --- live-match tracking ---------------------------------------------------
  let active = false
  const inflight = new Set<string>()
  /** providerMatchId → last match_info fetch timestamp */
  const lastScorecardFetch = new Map<string, number>()
  /**
   * Matches believed LIVE. Updated by discovery/summary phases: ids seen
   * with LIVE status are added; ids explicitly seen non-LIVE are removed;
   * ids absent from a response are kept (absence ≠ completion).
   */
  const liveCandidates = new Set<string>()

  /**
   * Page an offset-based list endpoint until exhausted. Page size is
   * provider-defined — stop when a page contributes no new ids (covers both
   * short final pages and offset-ignoring APIs).
   */
  async function pageThrough<T extends { id: string | number }>(
    endpoint: ProviderEndpoint,
    items: (raw: unknown) => T[],
  ): Promise<T[]> {
    const all: T[] = []
    const seenIds = new Set<string>()
    let offset = 0

    for (let page = 0; page < maxPages; page++) {
      const raw = await budgetedFetch(endpoint, { offset })
      const batch = items(raw)
      if (batch.length === 0) break

      let newOnPage = 0
      for (const item of batch) {
        const id = String(item.id)
        if (!seenIds.has(id)) {
          seenIds.add(id)
          newOnPage += 1
        }
        all.push(item)
      }
      offset += batch.length
      if (newOnPage === 0) break
    }
    return all
  }

  async function ingestAll(dtos: ProviderMatchDto[]): Promise<number> {
    const fetchedAt = new Date().toISOString()
    let ingested = 0
    for (const dto of dtos) {
      try {
        await ingestProviderMatch({ ...dto, fetchedAt }, db, { skipIdenticalSnapshot: true })
        ingested += 1
      } catch (err) {
        log(`ingest failed for ${dto.providerMatchId}: ${err instanceof Error ? err.message : String(err)}`)
      }
    }
    return ingested
  }

  /** Merge this response's statuses into liveCandidates. */
  function updateLiveCandidates(dtos: ProviderMatchDto[]): void {
    for (const dto of dtos) {
      if (dto.status === 'LIVE') liveCandidates.add(dto.providerMatchId)
      else if (dto.status === 'COMPLETED' || dto.status === 'SCHEDULED') {
        liveCandidates.delete(dto.providerMatchId)
      }
    }
  }

  async function phaseDiscovery(): Promise<void> {
    if (inflight.has('discovery')) return
    inflight.add('discovery')
    try {
      const entries = await pageThrough('matches', (raw) => {
        const parsed = matchesResponseSchema.parse(raw)
        return (parsed.data ?? []).map((e) => ({ ...e, id: String(e.id) }))
      })
      const dtos = entries.map((e) => mapMatchesEntryToDto(e, new Date()))
      const n = await ingestAll(dtos)
      updateLiveCandidates(dtos)
      log(`discovery: ${entries.length} matches, ${n} ingested`)
    } finally {
      inflight.delete('discovery')
    }
  }

  async function phaseScoreSummary(): Promise<void> {
    if (inflight.has('summary')) return
    inflight.add('summary')
    try {
      const entries = await pageThrough('cricScore', (raw) => {
        const parsed = cricScoreResponseSchema.parse(raw)
        return (parsed.data ?? []).map((e) => ({ ...e, id: String(e.id) }))
      })
      const dtos = entries.map((e) => mapCricScoreToDto(e, new Date()))
      const n = await ingestAll(dtos)
      updateLiveCandidates(dtos)
      log(`score summary: ${entries.length} matches, ${n} ingested`)
    } finally {
      inflight.delete('summary')
    }
  }

  async function phaseScorecard(): Promise<void> {
    if (inflight.has('scorecard')) return
    inflight.add('scorecard')
    try {
      const now = Date.now()
      // Least-recently-fetched first; per-match throttle; hard per-cycle cap.
      const candidates = [...liveCandidates]
        .filter((id) => now - (lastScorecardFetch.get(id) ?? 0) >= scorecardMs)
        .sort((a, b) => (lastScorecardFetch.get(a) ?? 0) - (lastScorecardFetch.get(b) ?? 0))
        .slice(0, maxScorecards)

      for (const id of candidates) {
        lastScorecardFetch.set(id, now)
        try {
          const raw = await budgetedFetch('match_info', { id })
          const parsed = matchInfoResponseSchema.parse(raw)
          const dto = mapMatchInfoToDto(parsed.data, new Date())
          await ingestProviderMatch(dto, db, { skipIdenticalSnapshot: true })
        } catch (err) {
          if (err instanceof BudgetExhaustedError) {
            log(`scorecard: daily budget exhausted — skipping remaining live matches`)
            break
          }
          const msg = err instanceof Error ? err.message : String(err)
          log(`match_info failed for ${id}: ${msg}`)
          await recordProviderFetchError(id, msg, db).catch(() => {})
        }
      }
      log(
        `scorecard: ${candidates.length} fetches attempted (${liveCandidates.size} live candidates), budget ${budgetUsed}/${dailyBudget}`,
      )
    } finally {
      inflight.delete('scorecard')
    }
  }

  /** One full cycle of every phase — used by tick() and tests. */
  async function tick(): Promise<void> {
    // Discovery + summary populate liveCandidates BEFORE scorecard picks
    // candidates; each pair is independent so one failure can't block others.
    await Promise.allSettled([phaseDiscovery(), phaseScoreSummary()])
    await phaseScorecard().catch((err) => {
      if (!(err instanceof BudgetExhaustedError)) {
        log(`scorecard failed: ${err instanceof Error ? err.message : String(err)}`)
      }
    })
    rollBudgetDay()
    log(`budget: ${budgetUsed}/${dailyBudget} requests used today (${budgetDay})`)
  }

  function schedule(label: string, intervalMs: number, fn: () => Promise<void>): void {
    const loop = () => {
      if (!active) return
      void fn()
        .catch((err) => {
          if (!(err instanceof BudgetExhaustedError)) {
            log(`${label} failed: ${err instanceof Error ? err.message : String(err)}`)
          }
        })
        .finally(() => {
          // Pending timeouts self-terminate via the `active` check above —
          // no handle bookkeeping needed for stop().
          if (active) setTimeout(loop, intervalMs)
        })
    }
    setTimeout(loop, intervalMs)
  }

  return {
    get running() {
      return active
    },
    start() {
      if (active) return
      if (!enabled) {
        log('disabled (CRICKETDATA_ENABLED=false or missing API key) — not starting')
        return
      }
      active = true
      schedule('discovery', discoveryMs, phaseDiscovery)
      schedule('score-summary', summaryMs, phaseScoreSummary)
      schedule('scorecard', scorecardMs, phaseScorecard)
      log(
        `started — discovery ${Math.round(discoveryMs / 60000)}min, ` +
          `summary ${Math.round(summaryMs / 60000)}min, ` +
          `scorecard ${Math.round(scorecardMs / 60000)}min/match ` +
          `(max ${maxScorecards}/cycle, budget ${dailyBudget}/day)`,
      )
    },
    stop() {
      active = false
      log('stopped')
    },
    tick,
    budgetStats() {
      rollBudgetDay()
      return { used: budgetUsed, budget: dailyBudget, day: budgetDay }
    },
  }
}

const syncs = new Map<string, ProviderSync>()

/** Process-wide singleton — prevents duplicate pollers. */
export function getOrCreateProviderSync(deps: ProviderSyncDeps = {}): ProviderSync {
  const key = 'cricapi'
  let sync = syncs.get(key)
  if (!sync) {
    sync = createProviderSync(deps)
    syncs.set(key, sync)
  }
  return sync
}
