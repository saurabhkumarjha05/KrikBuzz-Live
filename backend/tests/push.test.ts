// Push notification tests — web-push delivery is mocked; subscriptions
// use the real (test) database. VAPID env vars are set before module
// import so pushEnabled resolves true.
process.env.VAPID_PUBLIC_KEY = 'test-public-key'
process.env.VAPID_PRIVATE_KEY = 'test-private-key'
process.env.VAPID_SUBJECT = 'mailto:test@example.com'

import { describe, expect, it, vi, beforeAll, afterAll, beforeEach } from 'vitest'

const sendMock = vi.fn()
vi.mock('web-push', () => ({
  default: {
    setVapidDetails: vi.fn(),
    sendNotification: (...args: unknown[]) => sendMock(...args),
  },
}))

const { prisma } = await import('../src/config/database.js')
const { notifyWicket, saveSubscription, removeSubscription, pushEnabled } =
  await import('../src/modules/push/pushService.js')
const { DeliveryKind, MatchStatus } = await import('../src/generated/prisma/enums.js')

const RUN = Date.now()
const MATCH_ID = `test-push-${RUN}`

function fakeBall(seq: number, wickets: number) {
  return {
    id: `ball-${seq}`,
    matchId: MATCH_ID,
    seq,
    innings: 1,
    over: 0,
    ballInOver: seq,
    batter: 'Batter X',
    bowler: 'Bowler Y',
    runs: 0,
    extras: 0,
    wickets,
    deliveryKind: DeliveryKind.NORMAL,
    bowledAt: new Date(),
  } as never
}

beforeAll(async () => {
  await prisma.match.create({
    data: {
      id: MATCH_ID,
      teamOne: 'Push A',
      teamTwo: 'Push B',
      status: MatchStatus.LIVE,
      oversPerInnings: 20,
      currentInnings: 1,
    },
  })
})

afterAll(async () => {
  await prisma.pushSubscription.deleteMany({ where: { matchId: MATCH_ID } })
  await prisma.pushSubscription.deleteMany({ where: { endpoint: { contains: 'test-push' } } })
  await prisma.match.deleteMany({ where: { id: MATCH_ID } })
})

beforeEach(() => {
  sendMock.mockReset()
  sendMock.mockResolvedValue({ statusCode: 201 })
})

describe('push subscriptions', () => {
  it('saves and removes a subscription scoped to a user', async () => {
    await saveSubscription({
      endpoint: `https://push.test/${RUN}/a`,
      keys: { p256dh: 'p', auth: 'a' },
      userId: 'user-1',
      matchId: MATCH_ID,
    })
    const row = await prisma.pushSubscription.findUnique({
      where: { endpoint: `https://push.test/${RUN}/a` },
    })
    expect(row?.userId).toBe('user-1')
    expect(row?.matchId).toBe(MATCH_ID)

    // Wrong user cannot remove it.
    await removeSubscription(`https://push.test/${RUN}/a`, 'user-2')
    expect(
      await prisma.pushSubscription.count({ where: { endpoint: `https://push.test/${RUN}/a` } }),
    ).toBe(1)
    // Owner can.
    await removeSubscription(`https://push.test/${RUN}/a`, 'user-1')
    expect(
      await prisma.pushSubscription.count({ where: { endpoint: `https://push.test/${RUN}/a` } }),
    ).toBe(0)
  })
})

describe('notifyWicket', () => {
  it('is enabled with VAPID env configured', () => {
    expect(pushEnabled).toBe(true)
  })

  it('sends nothing for non-wicket deliveries', async () => {
    await saveSubscription({
      endpoint: `https://push.test/${RUN}/wicket`,
      keys: { p256dh: 'p', auth: 'a' },
      matchId: MATCH_ID,
    })
    await notifyWicket(MATCH_ID, fakeBall(9001, 0))
    expect(sendMock).not.toHaveBeenCalled()
  })

  it('notifies subscribers once per ball — dedupes retries', async () => {
    const ball = fakeBall(9002, 1)
    await notifyWicket(MATCH_ID, ball)
    await notifyWicket(MATCH_ID, ball) // same persisted ball again
    expect(sendMock).toHaveBeenCalledTimes(1)
    const payload = JSON.parse(sendMock.mock.calls[0][1] as string)
    expect(payload.title).toContain('WICKET')
    expect(payload.title).toContain('Push A vs Push B')
    expect(payload.url).toBe('/live')
    expect(payload.body).toContain('Batter X')
  })

  it('does not notify subscribers of other matches', async () => {
    sendMock.mockClear()
    await saveSubscription({
      endpoint: `https://push.test/${RUN}/other`,
      keys: { p256dh: 'p', auth: 'a' },
      matchId: 'some-other-match',
    })
    await notifyWicket(MATCH_ID, fakeBall(9003, 1))
    // Only the matchId-scoped + null subs for THIS match are notified.
    const endpoints = sendMock.mock.calls.map((c) => (c[0] as { endpoint: string }).endpoint)
    expect(endpoints).not.toContain(`https://push.test/${RUN}/other`)
  })

  it('deletes subscriptions on 404/410 (expired endpoints)', async () => {
    const endpoint = `https://push.test/${RUN}/gone`
    await saveSubscription({ endpoint, keys: { p256dh: 'p', auth: 'a' }, matchId: MATCH_ID })
    sendMock.mockImplementation((sub: { endpoint: string }) =>
      sub.endpoint === endpoint
        ? Promise.reject(Object.assign(new Error('gone'), { statusCode: 410 }))
        : Promise.resolve({ statusCode: 201 }),
    )
    await notifyWicket(MATCH_ID, fakeBall(9004, 1))
    expect(
      await prisma.pushSubscription.count({ where: { endpoint } }),
    ).toBe(0)
  })

  it('keeps subscriptions on transient errors', async () => {
    const endpoint = `https://push.test/${RUN}/flaky`
    await saveSubscription({ endpoint, keys: { p256dh: 'p', auth: 'a' }, matchId: MATCH_ID })
    sendMock.mockImplementation((sub: { endpoint: string }) =>
      sub.endpoint === endpoint
        ? Promise.reject(Object.assign(new Error('boom'), { statusCode: 500 }))
        : Promise.resolve({ statusCode: 201 }),
    )
    await notifyWicket(MATCH_ID, fakeBall(9005, 1))
    expect(
      await prisma.pushSubscription.count({ where: { endpoint } }),
    ).toBe(1)
  })
})
