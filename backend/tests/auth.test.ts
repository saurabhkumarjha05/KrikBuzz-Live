// Auth integration tests — real Express app + real Neon database.
// Uses fetch against an ephemeral port; no extra test dependencies.
import express, { type Express } from 'express'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import jwt from 'jsonwebtoken'
import bcrypt from 'bcrypt'
import { prisma } from '../src/config/database.js'
import { env } from '../src/config/env.js'
import { authRouter } from '../src/routes/auth.routes.js'
import { requireAuth, requireRole } from '../src/middleware/auth.js'
import { errorHandler } from '../src/middleware/errorHandler.js'

const RUN = Date.now()
const fanEmail = `authtest-fan-${RUN}@example.com`
const adminEmail = `authtest-admin-${RUN}@example.com`
const PASSWORD = 'StrongPassword123!'

let server: Server
let base: string
let app: Express

function api(path: string, init?: RequestInit) {
  return fetch(`${base}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  })
}

beforeAll(async () => {
  app = express()
  app.use(express.json())
  app.use('/api/auth', authRouter)

  // Test-only protected routes exercising the middleware.
  app.get('/api/private/fan', requireAuth, (req, res) => {
    res.json({ ok: true, userId: req.user!.id, role: req.user!.role })
  })
  app.get('/api/private/admin', requireAuth, requireRole('ADMIN'), (req, res) => {
    res.json({ ok: true, userId: req.user!.id, role: req.user!.role })
  })

  app.use(errorHandler)

  await new Promise<void>((r) => {
    server = app.listen(0, '127.0.0.1', r)
  })
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`

  // Pre-create an ADMIN user directly (bypasses public signup by design).
  await prisma.user.create({
    data: {
      email: adminEmail,
      name: 'Test Admin',
      role: 'ADMIN',
      hashedPassword: await bcrypt.hash(PASSWORD, 12),
    },
  })
})

afterAll(async () => {
  await prisma.user.deleteMany({
    where: { email: { in: [fanEmail, adminEmail, `authtest-case-${RUN}@example.com`] } },
  })
  await new Promise((r) => server.close(r))
})

describe('POST /api/auth/signup', () => {
  it('creates a FAN user, returns 201 { token, user }, normalizes email', async () => {
    const res = await api('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({
        email: `  AUTHTEST-FAN-${RUN}@EXAMPLE.COM `,
        password: PASSWORD,
        name: 'Test Fan',
      }),
    })
    expect(res.status).toBe(201)
    const body = await res.json()
    expect(typeof body.token).toBe('string')
    expect(body.user.email).toBe(fanEmail)
    expect(body.user.role).toBe('FAN')
    expect(body.user.name).toBe('Test Fan')
    expect(JSON.stringify(body)).not.toContain('hashedPassword')
  })

  it('rejects duplicate email with 409', async () => {
    const res = await api('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({ email: fanEmail, password: PASSWORD, name: 'Dupe' }),
    })
    expect(res.status).toBe(409)
    const body = await res.json()
    expect(body.error.code).toBe('EMAIL_TAKEN')
  })

  it('hashes the password with bcrypt — never plaintext', async () => {
    const user = await prisma.user.findUniqueOrThrow({ where: { email: fanEmail } })
    expect(user.hashedPassword).not.toBe(PASSWORD)
    expect(user.hashedPassword.startsWith('$2')).toBe(true)
    expect(await bcrypt.compare(PASSWORD, user.hashedPassword)).toBe(true)
  })

  it('ignores a client-supplied role — public signup is always FAN', async () => {
    const res = await api('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({
        email: `authtest-case-${RUN}@example.com`,
        password: PASSWORD,
        name: 'Role Escalation Attempt',
        role: 'ADMIN',
        hashedPassword: 'fake',
      }),
    })
    expect(res.status).toBe(201)
    const body = await res.json()
    expect(body.user.role).toBe('FAN')
    const db = await prisma.user.findUniqueOrThrow({
      where: { email: `authtest-case-${RUN}@example.com` },
    })
    expect(db.role).toBe('FAN')
    expect(db.hashedPassword).not.toBe('fake')
  })
})

describe('POST /api/auth/login', () => {
  it('returns 200 { token, user } for valid credentials', async () => {
    const res = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: fanEmail, password: PASSWORD }),
    })
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(typeof body.token).toBe('string')
    expect(body.user.email).toBe(fanEmail)
    expect(JSON.stringify(body)).not.toContain('hashedPassword')
  })

  it('rejects wrong password with generic 401', async () => {
    const res = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: fanEmail, password: 'WrongPassword999!' }),
    })
    expect(res.status).toBe(401)
    const body = await res.json()
    expect(body.error.code).toBe('INVALID_CREDENTIALS')
  })

  it('rejects unknown email with the same generic 401', async () => {
    const res = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: `ghost-${RUN}@example.com`, password: PASSWORD }),
    })
    expect(res.status).toBe(401)
    const body = await res.json()
    expect(body.error.code).toBe('INVALID_CREDENTIALS')
    expect(body.error.message).toBe('Invalid email or password')
  })
})

describe('JWT authentication middleware', () => {
  let fanToken: string
  let adminToken: string

  beforeAll(async () => {
    const fan = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: fanEmail, password: PASSWORD }),
    })
    fanToken = (await fan.json()).token
    const admin = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: adminEmail, password: PASSWORD }),
    })
    adminToken = (await admin.json()).token
  })

  it('rejects requests without a token', async () => {
    const res = await api('/api/private/fan')
    expect(res.status).toBe(401)
  })

  it('rejects malformed tokens', async () => {
    const res = await api('/api/private/fan', {
      headers: { Authorization: 'Bearer not-a-jwt' },
    })
    expect(res.status).toBe(401)
  })

  it('rejects expired tokens', async () => {
    const expired = jwt.sign(
      { sub: 'someone', role: 'FAN' },
      env.JWT_SECRET,
      { expiresIn: '50ms' },
    )
    await new Promise((r) => setTimeout(r, 150))
    const res = await api('/api/private/fan', {
      headers: { Authorization: `Bearer ${expired}` },
    })
    expect(res.status).toBe(401)
  })

  it('allows FAN on FAN-authorized route', async () => {
    const res = await api('/api/private/fan', {
      headers: { Authorization: `Bearer ${fanToken}` },
    })
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.ok).toBe(true)
    expect(body.role).toBe('FAN')
  })

  it('denies FAN from ADMIN-only route (403)', async () => {
    const res = await api('/api/private/admin', {
      headers: { Authorization: `Bearer ${fanToken}` },
    })
    expect(res.status).toBe(403)
  })

  it('allows ADMIN on ADMIN-only route', async () => {
    const res = await api('/api/private/admin', {
      headers: { Authorization: `Bearer ${adminToken}` },
    })
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.role).toBe('ADMIN')
  })
})
