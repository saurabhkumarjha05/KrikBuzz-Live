// Admin match-management integration tests — real Express app + real Neon DB.
// Covers authz (unauth/FAN/ADMIN), validation, demo protection, archive
// lifecycle rules, and that public match APIs stay consistent.
import express, { type Express } from 'express'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import bcrypt from 'bcrypt'
import { prisma } from '../src/config/database.js'
import { adminRouter } from '../src/routes/admin.routes.js'
import { matchesRouter } from '../src/routes/matches.routes.js'
import { errorHandler } from '../src/middleware/errorHandler.js'
import { login as authLogin } from '../src/services/auth.service.js'

const RUN = Date.now()
const fanEmail = `adminmatches-fan-${RUN}@example.com`
const adminEmail = `adminmatches-admin-${RUN}@example.com`
const PASSWORD = 'StrongPassword123!'
const MATCH_PREFIX = `admtest-${RUN}-`

let server: Server
let base: string
let fanToken: string
let adminToken: string

function api(path: string, init?: RequestInit) {
  return fetch(`${base}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  })
}

function auth(method: 'GET' | 'POST' | 'PATCH', path: string, token?: string, body?: unknown) {
  return api(path, {
    method,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

beforeAll(async () => {
  const app: Express = express()
  app.use(express.json())
  app.use('/api/admin', adminRouter)
  app.use('/api/matches', matchesRouter)
  app.use(errorHandler)

  await new Promise<void>((r) => {
    server = app.listen(0, '127.0.0.1', r)
  })
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`

  await prisma.user.create({
    data: {
      email: adminEmail,
      name: 'Test Admin',
      role: 'ADMIN',
      hashedPassword: await bcrypt.hash(PASSWORD, 12),
    },
  })
  await prisma.user.create({
    data: {
      email: fanEmail,
      name: 'Test Fan',
      role: 'FAN',
      hashedPassword: await bcrypt.hash(PASSWORD, 12),
    },
  })

  fanToken = (await authLogin({ email: fanEmail, password: PASSWORD })).token
  adminToken = (await authLogin({ email: adminEmail, password: PASSWORD })).token
})

afterAll(async () => {
  await prisma.match.deleteMany({ where: { id: { startsWith: MATCH_PREFIX } } })
  await prisma.user.deleteMany({ where: { email: { in: [fanEmail, adminEmail] } } })
  await new Promise((r) => server.close(r))
})

describe('authorization', () => {
  it('rejects unauthenticated requests with 401', async () => {
    expect((await auth('GET', '/api/admin/matches')).status).toBe(401)
    expect(
      (await auth('POST', '/api/admin/matches', undefined, { teamOne: 'A', teamTwo: 'B' })).status,
    ).toBe(401)
  })

  it('rejects FAN role with 403 on every management endpoint', async () => {
    expect((await auth('GET', '/api/admin/matches', fanToken)).status).toBe(403)
    expect(
      (await auth('POST', '/api/admin/matches', fanToken, { teamOne: 'A', teamTwo: 'B' })).status,
    ).toBe(403)
    expect(
      (await auth('PATCH', `/api/admin/matches/${MATCH_PREFIX}x`, fanToken, { venue: 'X' })).status,
    ).toBe(403)
    expect(
      (await auth('POST', `/api/admin/matches/${MATCH_PREFIX}x/archive`, fanToken)).status,
    ).toBe(403)
  })
})

describe('POST /api/admin/matches', () => {
  it('creates a match for ADMIN and returns 201', async () => {
    const res = await auth('POST', '/api/admin/matches', adminToken, {
      id: `${MATCH_PREFIX}one`,
      teamOne: 'India',
      teamTwo: 'Australia',
      venue: 'MCG',
      oversPerInnings: 20,
    })
    expect(res.status).toBe(201)
    const body = await res.json()
    expect(body.match.id).toBe(`${MATCH_PREFIX}one`)
    expect(body.match.status).toBe('SCHEDULED')
    expect(body.match.ballCount).toBe(0)
  })

  it('generates an id when omitted', async () => {
    const res = await auth('POST', '/api/admin/matches', adminToken, {
      teamOne: 'A',
      teamTwo: 'B',
    })
    expect(res.status).toBe(201)
    const body = await res.json()
    expect(typeof body.match.id).toBe('string')
    expect(body.match.id.length).toBeGreaterThan(0)
    // Track for cleanup — generated ids lack the prefix.
    await prisma.match.delete({ where: { id: body.match.id } })
  })

  it('rejects invalid data with 400', async () => {
    for (const bad of [
      {},
      { teamOne: '', teamTwo: 'B' },
      { teamOne: 'A', teamTwo: 'B', oversPerInnings: 0 },
      { teamOne: 'A', teamTwo: 'B', oversPerInnings: 999 },
      { teamOne: 'A', teamTwo: 'B', status: 'LIVE' },
      { teamOne: 'A', teamTwo: 'B', id: 'BAD ID!' },
      { teamOne: 'A'.repeat(101), teamTwo: 'B' },
    ]) {
      const res = await auth('POST', '/api/admin/matches', adminToken, bad)
      expect(res.status).toBe(400)
    }
  })

  it('returns 409 on duplicate id', async () => {
    const res = await auth('POST', '/api/admin/matches', adminToken, {
      id: `${MATCH_PREFIX}one`,
      teamOne: 'X',
      teamTwo: 'Y',
    })
    expect(res.status).toBe(409)
    expect((await res.json()).error.code).toBe('MATCH_ID_TAKEN')
  })
})

describe('GET /api/admin/matches', () => {
  it('lists all local matches including archived for ADMIN', async () => {
    const res = await auth('GET', '/api/admin/matches', adminToken)
    expect(res.status).toBe(200)
    const body = await res.json()
    const ids = body.matches.map((m: { id: string }) => m.id)
    expect(ids).toContain(`${MATCH_PREFIX}one`)
    expect(ids).toContain('demo')
    const m = body.matches.find((x: { id: string }) => x.id === `${MATCH_PREFIX}one`)
    expect(m.ballCount).toBe(0)
  })

  it('hides archived matches from the public list but keeps direct access', async () => {
    await auth('POST', `/api/admin/matches/${MATCH_PREFIX}one/archive`, adminToken)
    const adminList = await (await auth('GET', '/api/admin/matches', adminToken)).json()
    expect(adminList.matches.map((m: { id: string }) => m.id)).toContain(`${MATCH_PREFIX}one`)

    const publicList = await (await api('/api/matches')).json()
    expect(publicList.matches.map((m: { match: { id: string } }) => m.match.id)).not.toContain(
      `${MATCH_PREFIX}one`,
    )

    const detail = await api(`/api/matches/${MATCH_PREFIX}one/summary`)
    expect(detail.status).toBe(200)
  })
})

describe('PATCH /api/admin/matches/:id', () => {
  it('updates permitted metadata for ADMIN', async () => {
    const res = await auth('PATCH', `/api/admin/matches/${MATCH_PREFIX}one`, adminToken, {
      venue: 'The Gabba',
      oversPerInnings: 50,
      status: 'COMPLETED',
    })
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.match.venue).toBe('The Gabba')
    expect(body.match.oversPerInnings).toBe(50)
    expect(body.match.status).toBe('COMPLETED')
  })

  it('rejects empty patch bodies with 400', async () => {
    const res = await auth('PATCH', `/api/admin/matches/${MATCH_PREFIX}one`, adminToken, {})
    expect(res.status).toBe(400)
  })

  it('returns 404 for unknown matches', async () => {
    const res = await auth('PATCH', `/api/admin/matches/${MATCH_PREFIX}nope`, adminToken, {
      venue: 'X',
    })
    expect(res.status).toBe(404)
  })
})

describe('demo match protection', () => {
  it('blocks PATCH on the demo match with 403', async () => {
    const res = await auth('PATCH', '/api/admin/matches/demo', adminToken, { venue: 'X' })
    expect(res.status).toBe(403)
    expect((await res.json()).error.code).toBe('DEMO_MATCH_PROTECTED')
  })

  it('blocks archiving the demo match with 403', async () => {
    const res = await auth('POST', '/api/admin/matches/demo/archive', adminToken)
    expect(res.status).toBe(403)
    expect((await res.json()).error.code).toBe('DEMO_MATCH_PROTECTED')
  })

  it('cannot create a match with id "demo"', async () => {
    const res = await auth('POST', '/api/admin/matches', adminToken, {
      id: 'demo',
      teamOne: 'A',
      teamTwo: 'B',
    })
    expect(res.status).toBe(409)
  })
})

describe('archive lifecycle', () => {
  it('archives a non-live match and rejects a second archive', async () => {
    // ${MATCH_PREFIX}one is COMPLETED (from PATCH test) — archive it.
    const res = await auth('POST', `/api/admin/matches/${MATCH_PREFIX}one/archive`, adminToken)
    expect(res.status).toBe(200)
    expect((await res.json()).match.status).toBe('ARCHIVED')

    const again = await auth('POST', `/api/admin/matches/${MATCH_PREFIX}one/archive`, adminToken)
    expect(again.status).toBe(409)
    expect((await again.json()).error.code).toBe('MATCH_ALREADY_ARCHIVED')
  })

  it('refuses to archive a LIVE match', async () => {
    const id = `${MATCH_PREFIX}live`
    await auth('POST', '/api/admin/matches', adminToken, {
      id,
      teamOne: 'A',
      teamTwo: 'B',
      status: 'COMPLETED',
    })
    await prisma.match.update({ where: { id }, data: { status: 'LIVE' } })
    const res = await auth('POST', `/api/admin/matches/${id}/archive`, adminToken)
    expect(res.status).toBe(409)
    expect((await res.json()).error.code).toBe('MATCH_IS_LIVE')
    // Restore to COMPLETED so cleanup/other tests aren't affected.
    await prisma.match.update({ where: { id }, data: { status: 'COMPLETED' } })
  })

  it('un-archives via PATCH status (restores to public list)', async () => {
    const res = await auth('PATCH', `/api/admin/matches/${MATCH_PREFIX}one`, adminToken, {
      status: 'COMPLETED',
    })
    expect(res.status).toBe(200)
    const publicList = await (await api('/api/matches')).json()
    expect(publicList.matches.map((m: { match: { id: string } }) => m.match.id)).toContain(
      `${MATCH_PREFIX}one`,
    )
  })

  it('preserves match rows — archive deletes nothing', async () => {
    const match = await prisma.match.findUniqueOrThrow({
      where: { id: `${MATCH_PREFIX}one` },
    })
    expect(match.id).toBe(`${MATCH_PREFIX}one`)
  })
})

describe('existing APIs unaffected', () => {
  it('public match list still returns 200 with expected shape', async () => {
    const res = await api('/api/matches')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(Array.isArray(body.matches)).toBe(true)
    expect(body.matches.length).toBeGreaterThan(0)
  })

  it('demo match summary still resolves', async () => {
    const res = await api('/api/matches/demo/summary')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.match.id).toBe('demo')
  })
})
