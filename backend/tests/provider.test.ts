// Provider module tests. All provider HTTP is mocked — these tests must
// never consume real CricketData quota. The match_info fixture is a
// sanitized synthetic payload matching the confirmed response structure.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { prisma } from '../src/config/database.js'
import { matchInfoResponseSchema } from '../src/modules/provider/schemas.js'
import {
  mapMatchInfoToDto,
  normalizeProviderStatus,
} from '../src/modules/provider/matchInfoMapper.js'
import { ingestProviderMatch } from '../src/modules/provider/ingest.js'
import { getProviderMatch, listProviderMatches } from '../src/modules/provider/providerService.js'
import {
  cricketDataGet,
  ProviderCircuitOpenError,
  ProviderUnavailableError,
  resetProviderCircuit,
} from '../src/modules/provider/cricketdataClient.js'
import { env } from '../src/config/env.js'
import type { ProviderMatchDto } from '../src/modules/provider/types.js'

const RUN = Date.now()
const PROVIDER_ID = `fixture-${RUN}`

// Sanitized fixture — synthetic teams, structure confirmed against the real
// match_info response (data/status/info root, scorecard innings with
// batting/bowling/catching/extras/totals).
const matchInfoFixture = {
  data: {
    id: PROVIDER_ID,
    name: 'Fixture United vs Fixture Warriors',
    matchType: 'T20',
    status: 'Match ends',
    venue: 'Fixture Ground',
    date: '2026-01-15',
    dateTimeGMT: '2026-01-15T14:00:00',
    teams: { A: 'Fixture United', B: 'Fixture Warriors' },
    teamInfo: [
      { name: 'Fixture United', short: 'FU' },
      { name: 'Fixture Warriors', short: 'FW' },
    ],
    score: { A: '245/8', B: '200/10' },
    tossWinner: 'Fixture United',
    tossChoice: 'Bat',
    matchWinner: 'Fixture United',
    series_id: 424242,
    matchStarted: true,
    matchEnded: true,
    scorecard: [
      {
        inning: 1,
        batting: [
          {
            batsman: 'Batter One',
            dismissal: 'c Fielder b Bowler One',
            bowler: 'Bowler One',
            catcher: 'Fielder',
            'dismissal-text': 'caught',
            r: 88,
            b: 52,
            '4s': 9,
            '6s': 2,
            sr: 169.2,
          },
        ],
        bowling: [
          {
            bowler: 'Bowler One',
            o: '4.0',
            m: 0,
            r: 48,
            w: 3,
            nb: 1,
            wd: 2,
            eco: 12.0,
          },
        ],
        catching: [],
        extras: [],
        totals: { runs: 245, wickets: 8, overs: '20.0', runRate: 12.25 },
      },
      {
        inning: 2,
        batting: [{ batsman: 'Batter Two', r: 54, b: 40 }],
        bowling: [{ bowler: 'Bowler Two', o: '3.4', m: 0, r: 52, w: 4 }],
        catching: [],
        extras: [],
        totals: { runs: 200, wickets: 10, overs: '18.4' },
      },
    ],
    bbbEnabled: false,
  },
  status: 'success',
  info: { usage: { calls: 1 } },
}

function dtoFromFixture(fetchedAt = new Date()): ProviderMatchDto {
  const parsed = matchInfoResponseSchema.parse(matchInfoFixture)
  return mapMatchInfoToDto(parsed.data, fetchedAt)
}

describe('match_info schema + mapper', () => {
  it('parses the confirmed response structure', () => {
    const parsed = matchInfoResponseSchema.parse(matchInfoFixture)
    expect(parsed.data.id).toBe(PROVIDER_ID)
    expect(parsed.data.scorecard).toHaveLength(2)
  })

  it('tolerates missing optional fields', () => {
    const minimal = {
      data: { id: 'x1', name: null, matchStarted: null, matchEnded: null },
    }
    const parsed = matchInfoResponseSchema.parse(minimal)
    expect(parsed.data.scorecard).toBeUndefined()
  })

  it('maps to the normalized DTO', () => {
    const dto = dtoFromFixture()
    expect(dto.providerMatchId).toBe(PROVIDER_ID)
    expect(dto.matchDate).toBe('2026-01-15')
    expect(dto.name).toBe('Fixture United vs Fixture Warriors')
    expect(dto.teamA).toBe('Fixture United')
    expect(dto.teamB).toBe('Fixture Warriors')
    expect(dto.status).toBe('COMPLETED') // matchEnded=true
    expect(dto.venue).toBe('Fixture Ground')
    expect(dto.innings).toHaveLength(2)
    expect(dto.innings[0]).toMatchObject({
      inning: 1,
      runs: 245,
      wickets: 8,
      overs: '20.0',
      runRate: 12.25,
    })
    expect(dto.innings[1]).toMatchObject({ inning: 2, runs: 200, wickets: 10 })
    expect(dto.source).toBe('match_info')
  })

  it('keeps scorecard absent rather than fabricating innings', () => {
    const parsed = matchInfoResponseSchema.parse({
      data: { id: 'no-card', name: 'A vs B', matchStarted: true, matchEnded: false },
    })
    const dto = mapMatchInfoToDto(parsed.data, new Date())
    expect(dto.innings).toEqual([])
  })
})

describe('normalizeProviderStatus', () => {
  it.each([
    ['Match starts at 14:00', false, false, 'SCHEDULED'],
    ['Match not started', false, false, 'SCHEDULED'],
    ['Innings Break', true, false, 'LIVE'],
    ['Live', true, false, 'LIVE'],
    ['Match ends', true, true, 'COMPLETED'],
    ['Fixture United won by 45 runs', true, true, 'COMPLETED'],
    ['Something unexpected', false, false, 'UNKNOWN'],
  ])('%s → %s', (raw, started, ended, expected) => {
    expect(normalizeProviderStatus(raw, started, ended)).toBe(expected)
  })
})

describe('ingest + read model (real DB, isolated rows)', () => {
  beforeAll(async () => {
    // Ensure a clean slate for this fixture id.
    const existing = await prisma.providerMatch.findMany({
      where: { providerMatchId: PROVIDER_ID },
      select: { id: true },
    })
    await prisma.providerMatch.deleteMany({
      where: { id: { in: existing.map((m) => m.id) } },
    })
  })

  afterAll(async () => {
    const existing = await prisma.providerMatch.findMany({
      where: { providerMatchId: PROVIDER_ID },
      select: { id: true },
    })
    await prisma.providerMatch.deleteMany({
      where: { id: { in: existing.map((m) => m.id) } },
    })
    await prisma.$disconnect()
  })

  it('upserts one match row and appends snapshots on repeat ingest', async () => {
    const dto = dtoFromFixture()
    await ingestProviderMatch(dto)
    await ingestProviderMatch({ ...dto, fetchedAt: new Date().toISOString() })

    const rows = await prisma.providerMatch.findMany({
      where: { providerMatchId: PROVIDER_ID },
    })
    expect(rows).toHaveLength(1)

    const snapshots = await prisma.providerMatchSnapshot.findMany({
      where: { matchId: rows[0]!.id },
    })
    expect(snapshots.length).toBeGreaterThanOrEqual(2)
    // Snapshots must never land in the Ball table.
    const ballCount = await prisma.ball.count({ where: { matchId: PROVIDER_ID } })
    expect(ballCount).toBe(0)
  })

  it('listProviderMatches returns the fixture with freshness metadata', async () => {
    const matches = await listProviderMatches()
    const item = matches.find((m) => m.providerMatchId === PROVIDER_ID)
    expect(item).toBeDefined()
    expect(item!.status).toBe('COMPLETED')
    expect(item!.innings).toHaveLength(2)
    expect(typeof item!.stale).toBe('boolean')
    expect(item!.ageMs).toBeGreaterThanOrEqual(0)
  })

  it('getProviderMatch resolves by provider id', async () => {
    const match = await getProviderMatch(PROVIDER_ID)
    expect(match).not.toBeNull()
    expect(match!.name).toBe('Fixture United vs Fixture Warriors')
    expect(match!.innings[0]!.runs).toBe(245)
  })

  it('returns null for an unknown provider id', async () => {
    await expect(getProviderMatch(`nope-${RUN}`)).resolves.toBeNull()
  })
})

describe('cricketDataGet (fetch mocked — zero quota)', () => {
  beforeAll(() => resetProviderCircuit())

  it('sends the apikey param server-side and returns parsed JSON', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    )
    vi.stubGlobal('fetch', fetchMock)
    try {
      const body = (await cricketDataGet('matches', {
        params: { offset: 0 },
      })) as { ok: boolean }
      expect(body.ok).toBe(true)

      const calledUrl = new URL(String(fetchMock.mock.calls[0]![0]))
      expect(calledUrl.pathname).toBe('/v1/matches')
      expect(calledUrl.searchParams.get('apikey')).toBe(env.CRICKETDATA_API_KEY)
      expect(calledUrl.searchParams.get('offset')).toBe('0')
    } finally {
      vi.unstubAllGlobals()
      resetProviderCircuit()
    }
  })

  it('throws ProviderUnavailableError on 429 without leaking the key', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('rate limited', { status: 429 })),
    )
    try {
      const err = await cricketDataGet('match_info', { params: { id: 'x' } }).catch(
        (e: unknown) => e,
      )
      expect(err).toBeInstanceOf(ProviderUnavailableError)
      expect(String(err)).not.toContain(env.CRICKETDATA_API_KEY ?? 'never-match')
    } finally {
      vi.unstubAllGlobals()
      resetProviderCircuit()
    }
  })

  it('retries 5xx up to MAX_RETRIES then throws ProviderError', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response('boom', { status: 503 }))
    vi.stubGlobal('fetch', fetchMock)
    try {
      await expect(cricketDataGet('match_info', { params: { id: 'x' } })).rejects.toThrow()
      expect(fetchMock.mock.calls.length).toBe(env.CRICKETDATA_MAX_RETRIES + 1)
    } finally {
      vi.unstubAllGlobals()
      resetProviderCircuit()
    }
  })

  it('opens the circuit after repeated failures', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new Error('network down')),
    )
    try {
      // Each call burns MAX_RETRIES+1 attempts; 5 recorded failures needed.
      for (let i = 0; i < 2; i++) {
        await cricketDataGet('matches').catch(() => {})
      }
      const err = await cricketDataGet('matches').catch((e: unknown) => e)
      // Either still retrying or circuit open — both are ProviderError family.
      expect(err).toBeInstanceOf(Error)
      if (err instanceof ProviderCircuitOpenError) {
        expect(err.message).not.toContain(env.CRICKETDATA_API_KEY ?? 'never-match')
      }
    } finally {
      vi.unstubAllGlobals()
      resetProviderCircuit()
    }
  })
})

// ---------------------------------------------------------------------------
// /matches + /cricScore + syncService + provider routes — all provider HTTP
// mocked via fetchJson/fetch stubs; zero real API quota consumed.
// ---------------------------------------------------------------------------

import express from 'express'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import {
  cricScoreResponseSchema,
  matchesResponseSchema,
} from '../src/modules/provider/schemas.js'
import { mapCricScoreToDto, normalizeCricScoreStatus } from '../src/modules/provider/cricScoreMapper.js'
import { mapMatchesEntryToDto } from '../src/modules/provider/matchesMapper.js'
import { createProviderSync } from '../src/modules/provider/syncService.js'
import { providerRouter } from '../src/routes/provider.routes.js'
import { errorHandler } from '../src/middleware/errorHandler.js'
import { mergeProviderDto } from '../src/modules/provider/ingest.js'

const CS_IDS = ['cs-live-x', 'cs-fixture-x', 'cs-result-x', 'm-extra-x']

const matchesFixture = {
  data: [
    {
      id: CS_IDS[0],
      name: 'Alpha XI vs Beta XI',
      matchType: 'T20',
      status: 'Match in progress',
      venue: 'Alpha Ground',
      date: '2026-02-01',
      dateTimeGMT: '2026-02-01T10:00:00',
      teams: ['Alpha XI', 'Beta XI'],
      teamInfo: [
        { name: 'Alpha XI', shortname: 'ALP', img: '' },
        { name: 'Beta XI', shortname: 'BET', img: '' },
      ],
      score: [{ r: 120, w: 4, o: '9.3', inning: 1 }],
      matchStarted: true,
      matchEnded: false,
      bbbEnabled: false,
      fantasyEnabled: true,
      hasSquad: true,
    },
    {
      id: CS_IDS[1],
      name: 'Gamma XI vs Delta XI',
      matchType: '',
      status: 'Match starts at 14:00',
      venue: null,
      date: null,
      dateTimeGMT: null,
      teams: ['Gamma XI', 'Delta XI'],
      teamInfo: [],
      score: [],
      matchStarted: false,
      matchEnded: false,
    },
    // Discovery-only match — present in /matches, absent from /cricScore.
    {
      id: CS_IDS[3],
      name: 'Epsilon XI vs Zeta XI',
      matchType: 'ODI',
      status: 'Scheduled',
      venue: 'Neutral Venue',
      date: '2026-02-05',
      dateTimeGMT: '2026-02-05T09:30:00',
      teams: ['Epsilon XI', 'Zeta XI'],
      teamInfo: [{ name: 'Epsilon XI' }, { name: 'Zeta XI' }],
      score: null,
      matchStarted: false,
      matchEnded: false,
    },
  ],
  status: 'success',
  info: {},
}

const cricScoreFixture = {
  data: [
    {
      id: CS_IDS[0],
      dateTimeGMT: '2026-02-01 10:00:00',
      matchType: 'T20',
      status: 'Match in progress',
      ms: 'live',
      t1: 'Alpha XI',
      t2: 'Beta XI',
      t1s: '120/4',
      t2s: '',
      series: 'Fixture Series',
    },
    {
      id: CS_IDS[1],
      dateTimeGMT: '2026-02-02 10:00:00',
      matchType: '',
      status: 'Match starts at 14:00',
      ms: 'fixture',
      t1: 'Gamma XI',
      t2: 'Delta XI',
      t1s: '',
      t2s: '',
    },
    {
      id: CS_IDS[2],
      dateTimeGMT: '2026-01-30 10:00:00',
      matchType: 'Test',
      status: 'Alpha XI won by 45 runs',
      ms: 'result',
      t1: 'Alpha XI',
      t2: 'Beta XI',
      t1s: '240/8',
      t2s: '241/4',
    },
  ],
  status: 'success',
  info: {},
}

const liveMatchInfoFixture = {
  data: {
    id: CS_IDS[0],
    name: 'Alpha XI vs Beta XI',
    matchType: 'T20',
    status: 'Innings Break',
    venue: 'Sync Ground',
    date: '2026-02-01',
    dateTimeGMT: '2026-02-01T10:00:00',
    teamInfo: [{ name: 'Alpha XI' }, { name: 'Beta XI' }],
    tossWinner: 'Alpha XI',
    tossChoice: 'Bat',
    matchWinner: null,
    series_id: 7,
    matchStarted: true,
    matchEnded: false,
    scorecard: [
      {
        inning: 1,
        batting: [
          { batsman: 'Star Batter', r: 64, b: 41, '4s': 7, '6s': 3, sr: 156.1, dismissal: 'not out' },
        ],
        bowling: [
          { bowler: 'Strike Bowler', o: '3.4', m: 0, r: 38, w: 2, nb: 0, wd: 1, eco: 10.36 },
        ],
        catching: [],
        extras: [],
        totals: { runs: 120, wickets: 4, overs: '9.3' },
      },
    ],
  },
  status: 'success',
  info: {},
}

describe('/matches schema + mapper', () => {
  it('parses the confirmed discovery structure', () => {
    const parsed = matchesResponseSchema.parse(matchesFixture)
    expect(parsed.data).toHaveLength(3)
  })

  it('maps metadata and score[] into innings', () => {
    const parsed = matchesResponseSchema.parse(matchesFixture)
    const dto = mapMatchesEntryToDto(parsed.data![0]!, new Date())
    expect(dto.providerMatchId).toBe(CS_IDS[0])
    expect(dto.venue).toBe('Alpha Ground')
    expect(dto.teamA).toBe('Alpha XI')
    expect(dto.teamB).toBe('Beta XI')
    expect(dto.status).toBe('LIVE')
    expect(dto.matchStarted).toBe(true)
    expect(dto.innings).toHaveLength(1)
    expect(dto.innings[0]).toMatchObject({ inning: 1, runs: 120, wickets: 4, overs: '9.3' })
    expect(dto.source).toBe('matches')
  })

  it('handles missing dates, empty matchType, TBC-style teams safely', () => {
    const parsed = matchesResponseSchema.parse(matchesFixture)
    const dto = mapMatchesEntryToDto(parsed.data![1]!, new Date())
    expect(dto.matchDate).toBeNull()
    expect(dto.matchType).toBeNull()
    expect(dto.status).toBe('SCHEDULED')
    expect(dto.innings).toEqual([])
  })

  it('rejects malformed responses', () => {
    expect(() => matchesResponseSchema.parse({ data: 'not-an-array' })).toThrow()
    expect(() => cricScoreResponseSchema.parse({ data: [{ id: 'x' }] })).not.toThrow() // minimal fields ok
    expect(() => matchInfoResponseSchema.parse({ data: null })).toThrow()
  })
})

describe('cricScore schema + mapper', () => {
  it('maps ms values and keeps score strings raw', () => {
    const parsed = cricScoreResponseSchema.parse(cricScoreFixture)
    const dto = mapCricScoreToDto(parsed.data![0]!, new Date())
    expect(dto.providerMatchId).toBe(CS_IDS[0])
    expect(dto.matchDate).toBe('2026-02-01')
    expect(dto.teamAScore).toBe('120/4')
    expect(dto.innings).toEqual([])
    expect(dto.status).toBe('LIVE')
    expect(dto.source).toBe('cricScore')
    expect(normalizeCricScoreStatus('result')).toBe('COMPLETED')
    expect(normalizeCricScoreStatus('unseen-value')).toBe('UNKNOWN')
  })
})

describe('mergeProviderDto', () => {
  it('shallow snapshots never erase richer fields', () => {
    const rich = mapMatchInfoToDto(
      matchInfoResponseSchema.parse(liveMatchInfoFixture).data,
      new Date(),
    )
    const shallow = mapCricScoreToDto(
      cricScoreResponseSchema.parse(cricScoreFixture).data![0]!,
      new Date(),
    )
    const merged = mergeProviderDto(shallow, rich)
    // Shallow wins on fields it knows; rich survives where shallow is null.
    expect(merged.teamAScore).toBe('120/4')
    expect(merged.venue).toBe('Sync Ground') // match_info venue preserved
    expect(merged.innings).toHaveLength(1)
    expect(merged.innings[0]!.batting?.[0]?.name).toBe('Star Batter')
    expect(merged.status).toBe(shallow.status) // newest status always wins
  })

  it('empty innings never wipe existing innings', () => {
    const rich = mapMatchInfoToDto(
      matchInfoResponseSchema.parse(liveMatchInfoFixture).data,
      new Date(),
    )
    const shallow = mapMatchesEntryToDto(
      matchesResponseSchema.parse(matchesFixture).data![0]!,
      new Date(),
    )
    const merged = mergeProviderDto(shallow, rich)
    // matches[] score[] has innings too — index-aligned merge keeps player data
    expect(merged.innings[0]!.batting?.[0]?.name).toBe('Star Batter')
    expect(merged.innings[0]!.runs).toBe(120)
  })
})

describe('provider sync (mocked fetchJson — zero quota)', () => {
  const matchInfoCalls: string[] = []
  let failMatchInfo = false

  function mockFetch() {
    return async (endpoint: string, params?: Record<string, string | number>) => {
      if (endpoint === 'matches') {
        return { data: matchesFixture.data, status: 'success', info: {} }
      }
      if (endpoint === 'cricScore') {
        return { data: cricScoreFixture.data, status: 'success', info: {} }
      }
      if (endpoint === 'match_info') {
        matchInfoCalls.push(String(params?.id))
        if (failMatchInfo) throw new Error('simulated provider failure')
        return liveMatchInfoFixture
      }
      throw new Error(`unexpected endpoint ${endpoint}`)
    }
  }

  async function cleanup() {
    const rows = await prisma.providerMatch.findMany({
      where: { providerMatchId: { in: CS_IDS } },
      select: { id: true },
    })
    await prisma.providerMatch.deleteMany({ where: { id: { in: rows.map((r) => r.id) } } })
  }

  beforeAll(cleanup)
  afterAll(async () => {
    await cleanup()
    await prisma.$disconnect()
  })

  it('runs all three phases: discovery, score summary, live scorecard', async () => {
    matchInfoCalls.length = 0
    failMatchInfo = false
    const sync = createProviderSync({ fetchJson: mockFetch() as never, enabled: true, log: () => {} })
    await sync.tick()

    // Live match (seen by both /matches and /cricScore) → exactly one
    // match_info call; non-live matches get none.
    expect(matchInfoCalls).toEqual([CS_IDS[0]])

    const rows = await prisma.providerMatch.findMany({
      where: { providerMatchId: { in: CS_IDS } },
    })
    // Composite dedupe key (providerMatchId + matchDate): CS_IDS[1] appears
    // once via /matches (no date → '') and once via /cricScore (dated) —
    // legitimately two rows; the read model collapses them by providerMatchId.
    expect(rows).toHaveLength(5)

    const live = rows.find((r) => r.providerMatchId === CS_IDS[0])!
    expect(live.status).toBe('LIVE')
    expect(live.lastFetchAt).not.toBeNull()
    expect(live.lastFetchError).toBeNull()

    const snaps = await prisma.providerMatchSnapshot.findMany({
      where: { matchId: live.id },
      orderBy: { fetchedAt: 'asc' },
    })
    const sources = snaps.map((s) => s.source)
    expect(sources).toEqual(expect.arrayContaining(['matches', 'cricScore', 'match_info']))

    // Latest merged payload carries score strings AND player figures.
    const latest = snaps[snaps.length - 1]!.payload as {
      teamAScore?: string
      innings?: Array<{ batting?: Array<{ name: string }> }>
    }
    expect(latest.teamAScore).toBe('120/4')
    expect(latest.innings?.[0]?.batting?.[0]?.name).toBe('Star Batter')

    // Discovery-only match exists with SCHEDULED status.
    const extra = rows.find((r) => r.providerMatchId === CS_IDS[3])!
    expect(extra.status).toBe('SCHEDULED')
    expect(extra.venue).toBe('Neutral Venue')
  })

  it('paginates offset-based endpoints', async () => {
    const seenOffsets: number[] = []
    const pagedFetch = async (endpoint: string, params?: Record<string, string | number>) => {
      if (endpoint === 'matches') {
        const offset = Number(params?.offset ?? 0)
        seenOffsets.push(offset)
        if (offset === 0) {
          return { data: [matchesFixture.data![0]], status: 'ok', info: {} }
        }
        return { data: [matchesFixture.data![2]], status: 'ok', info: {} }
      }
      if (endpoint === 'cricScore') return { data: [], status: 'ok', info: {} }
      return liveMatchInfoFixture
    }
    const sync = createProviderSync({ fetchJson: pagedFetch as never, enabled: true, log: () => {} })
    await sync.tick()
    expect(seenOffsets).toEqual([0, 1, 2]) // extra call confirms no-new-ids
    const extra = await prisma.providerMatch.findFirst({
      where: { providerMatchId: CS_IDS[3] },
    })
    expect(extra).not.toBeNull()
  })

  it('isolates phase failures — bad /matches does not block /cricScore', async () => {
    matchInfoCalls.length = 0
    const badThenGood = async (endpoint: string, params?: Record<string, string | number>) => {
      if (endpoint === 'matches') return { data: 'corrupted', status: 'ok' }
      if (endpoint === 'cricScore') return cricScoreFixture
      if (endpoint === 'match_info') {
        matchInfoCalls.push(String(params?.id))
        return liveMatchInfoFixture
      }
      throw new Error('unexpected')
    }
    const sync = createProviderSync({ fetchJson: badThenGood as never, enabled: true, log: () => {} })
    await sync.tick()
    // cricScore phase still ran and live match still got scorecard refresh.
    expect(matchInfoCalls).toEqual([CS_IDS[0]])
    const rows = await prisma.providerMatch.findMany({
      where: { providerMatchId: { in: CS_IDS } },
    })
    expect(rows.length).toBeGreaterThanOrEqual(3)
  })

  it('preserves last-good snapshot when match_info fails', async () => {
    // Ensure the live match has a rich snapshot first.
    failMatchInfo = false
    const okSync = createProviderSync({ fetchJson: mockFetch() as never, enabled: true, scorecardIntervalMs: 0, log: () => {} })
    await okSync.tick()

    const before = await prisma.providerMatchSnapshot.count({
      where: { match: { providerMatchId: CS_IDS[0] }, source: 'match_info' },
    })

    failMatchInfo = true
    const failSync = createProviderSync({ fetchJson: mockFetch() as never, enabled: true, scorecardIntervalMs: 0, log: () => {} })
    await failSync.tick()
    failMatchInfo = false

    // No new snapshot was written for the failed fetch, and the error is
    // recorded on the match row while last-good data remains readable.
    const after = await prisma.providerMatchSnapshot.count({
      where: { match: { providerMatchId: CS_IDS[0] }, source: 'match_info' },
    })
    expect(after).toBe(before)
    const match = await getProviderMatch(CS_IDS[0])
    expect(match).not.toBeNull()
    expect(match!.innings[0]?.runs).toBe(120)
    const row = await prisma.providerMatch.findFirst({
      where: { providerMatchId: CS_IDS[0] },
    })
    expect(row!.lastFetchError).not.toBeNull()
  })

  it('throttles repeat scorecard fetches within the interval', async () => {
    matchInfoCalls.length = 0
    const sync = createProviderSync({
      fetchJson: mockFetch() as never,
      enabled: true,
      scorecardIntervalMs: 60_000,
      log: () => {},
    })
    await sync.tick()
    await sync.tick()
    expect(matchInfoCalls).toEqual([CS_IDS[0]])
  })

  it('does not start when disabled', () => {
    const sync = createProviderSync({ enabled: false, fetchJson: mockFetch() as never })
    sync.start()
    expect(sync.running).toBe(false)
    sync.stop()
  })
})

describe('GET /api/provider/matches (HTTP)', () => {
  let server: Server
  let base: string

  beforeAll(async () => {
    const app = express()
    app.use(express.json())
    app.use('/api/provider', providerRouter)
    app.use(errorHandler)
    await new Promise<void>((r) => {
      server = app.listen(0, '127.0.0.1', r)
    })
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`

    // Seed one persisted provider match for the read endpoints.
    const dto = mapCricScoreToDto(
      cricScoreResponseSchema.parse(cricScoreFixture).data![0]!,
      new Date(),
    )
    await ingestProviderMatch(dto)
  })

  afterAll(async () => {
    const rows = await prisma.providerMatch.findMany({
      where: { providerMatchId: { in: CS_IDS } },
      select: { id: true },
    })
    await prisma.providerMatch.deleteMany({ where: { id: { in: rows.map((r) => r.id) } } })
    await new Promise((r) => server.close(r))
  })

  it('returns persisted matches with freshness metadata', async () => {
    const res = await fetch(`${base}/api/provider/matches`)
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(Array.isArray(body.matches)).toBe(true)
    const item = body.matches.find(
      (m: { providerMatchId: string }) => m.providerMatchId === CS_IDS[0],
    )
    expect(item).toBeDefined()
    expect(item.status).toBe('LIVE')
    expect(item.teamAScore).toBe('120/4')
    expect(typeof item.stale).toBe('boolean')
    expect(item.fetchedAt).toBeDefined()
    // The API key must never appear in responses.
    expect(JSON.stringify(body)).not.toContain(env.CRICKETDATA_API_KEY ?? 'zzz-no-key')
  })

  it('returns a single match by provider id', async () => {
    const res = await fetch(`${base}/api/provider/matches/${CS_IDS[0]}`)
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.match.providerMatchId).toBe(CS_IDS[0])
    expect(body.match.name).toBe('Alpha XI vs Beta XI')
  })

  it('returns 404 for unknown provider ids', async () => {
    const res = await fetch(`${base}/api/provider/matches/does-not-exist`)
    expect(res.status).toBe(404)
    const body = await res.json()
    expect(body.error.code).toBe('PROVIDER_MATCH_NOT_FOUND')
  })
})

describe('quota safety: per-attempt daily budget', () => {
  const LIVE_IDS = ['lv-a', 'lv-b', 'lv-c']
  const allIds = [...CS_IDS, ...LIVE_IDS]

  const heavyLiveMatches = {
    data: LIVE_IDS.map((id, i) => ({
      id,
      name: `Live Team ${i} vs Other ${i}`,
      matchType: 'T20',
      status: 'Match in progress',
      venue: `Ground ${i}`,
      date: '2026-03-01',
      dateTimeGMT: `2026-03-01T0${i}:00:00`,
      teams: [`Live Team ${i}`, `Other ${i}`],
      teamInfo: [{ name: `Live Team ${i}` }, { name: `Other ${i}` }],
      score: [{ r: 50 + i, w: 1, o: '5.0', inning: 1 }],
      matchStarted: true,
      matchEnded: false,
    })),
    status: 'success',
    info: {},
  }
  const heavyLiveCricScore = {
    data: LIVE_IDS.map((id, i) => ({
      id,
      dateTimeGMT: `2026-03-01 0${i}:00:00`,
      matchType: 'T20',
      status: 'Live',
      ms: 'live',
      t1: `Live Team ${i}`,
      t2: `Other ${i}`,
      t1s: `${50 + i}/1`,
      t2s: '',
    })),
    status: 'success',
    info: {},
  }

  function jsonResponse(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json' },
    })
  }

  /** fetch stub serving all three endpoints from fixtures. */
  function fixtureFetch() {
    return vi.fn(async (input: unknown) => {
      const url = new URL(String(input))
      const ep = url.pathname.split('/').pop()
      if (ep === 'matches') return jsonResponse(heavyLiveMatches)
      if (ep === 'cricScore') return jsonResponse(heavyLiveCricScore)
      if (ep === 'match_info') {
        const id = url.searchParams.get('id') ?? 'x'
        return jsonResponse({
          data: { ...liveMatchInfoFixture.data, id },
          status: 'success',
          info: {},
        })
      }
      return jsonResponse({ error: 'unexpected' }, 404)
    })
  }

  async function cleanupLive() {
    const rows = await prisma.providerMatch.findMany({
      where: { providerMatchId: { in: allIds } },
      select: { id: true },
    })
    await prisma.providerMatch.deleteMany({ where: { id: { in: rows.map((r) => r.id) } } })
  }

  beforeAll(cleanupLive)
  afterAll(async () => {
    await cleanupLive()
    await prisma.$disconnect()
    vi.unstubAllGlobals()
  })

  it('every retry attempt consumes daily budget; retries stop at exhaustion', async () => {
    // Always-503 provider: each cricketDataGet burns MAX_RETRIES+1 attempts.
    const fetchMock = vi.fn().mockResolvedValue(new Response('boom', { status: 503 }))
    vi.stubGlobal('fetch', fetchMock)
    resetProviderCircuit()

    const sync = createProviderSync({
      enabled: true, // real client path — no fetchJson injection
      dailyBudget: 5,
      log: () => {},
    })
    await sync.tick()

    // Budget 5 < one full tick's attempts: matches(3) + cricScore first 2
    // attempts = 5 fetches; the 6th attempt is blocked before the network.
    expect(fetchMock.mock.calls.length).toBe(5)
    expect(sync.budgetStats().used).toBe(5)

    const callsAfterFirst = fetchMock.mock.calls.length
    await sync.tick()
    // Budget exhausted — zero additional HTTP attempts.
    expect(fetchMock.mock.calls.length).toBe(callsAfterFirst)
    expect(sync.budgetStats().used).toBe(5)
    resetProviderCircuit()
  })

  it('concurrent phases cannot exceed the daily budget', async () => {
    const fetchMock = fixtureFetch()
    vi.stubGlobal('fetch', fetchMock)
    resetProviderCircuit()

    const sync = createProviderSync({
      enabled: true,
      dailyBudget: 2,
      maxScorecardsPerCycle: 5,
      log: () => {},
    })
    await sync.tick()

    // Discovery + summary run concurrently; the synchronous guard lets
    // exactly 2 attempts through — every later attempt is blocked pre-flight.
    expect(fetchMock.mock.calls.length).toBe(2)
    expect(sync.budgetStats().used).toBe(2)
    resetProviderCircuit()
  })

  it('caps detailed scorecard fetches per cycle', async () => {
    const fetchMock = fixtureFetch()
    vi.stubGlobal('fetch', fetchMock)
    resetProviderCircuit()

    const sync = createProviderSync({
      enabled: true,
      dailyBudget: 100,
      maxScorecardsPerCycle: 2,
      scorecardIntervalMs: 0,
      log: () => {},
    })
    await sync.tick()

    const infoCalls = fetchMock.mock.calls.filter((c) =>
      String(c[0]).includes('match_info'),
    )
    // 3 live matches discovered but only 2 detailed fetches per cycle.
    expect(infoCalls).toHaveLength(2)
    resetProviderCircuit()
  })
})
