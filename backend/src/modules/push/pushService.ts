// Web Push delivery for wicket alerts.
//
// Guarantees:
//  - VAPID keys are server-side only; the public key is exposed to clients
//    solely via GET /api/push/vapid-key (it is public by design).
//  - Sending is fire-and-forget: callers `void` the promise so ball
//    persistence and WebSocket fan-out are never blocked or failed by push.
//  - Duplicate prevention is two-layered: an in-process Set keyed by
//    `${matchId}:${seq}` (a ball is persisted exactly once) plus endpoint
//    uniqueness in the DB. Push failures for gone endpoints (404/410)
//    delete the stale subscription row.
//  - When VAPID env vars are absent the module is a no-op — the feature
//    degrades to "not configured" rather than erroring ball delivery.

import webpush from 'web-push'
import { env } from '../../config/env.js'
import { prisma } from '../../config/database.js'
import { scoreForMatch } from '../scoring/scoreService.js'
import type { Ball, Match } from '../../generated/prisma/client.js'

export const pushEnabled = Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY)

if (pushEnabled) {
  webpush.setVapidDetails(env.VAPID_SUBJECT, env.VAPID_PUBLIC_KEY!, env.VAPID_PRIVATE_KEY!)
}

export function getVapidPublicKey(): string | null {
  return env.VAPID_PUBLIC_KEY ?? null
}

export interface PushSubscriptionInput {
  endpoint: string
  keys: { p256dh: string; auth: string }
  userId?: string
  matchId?: string
}

/** Upsert a subscription — re-subscribing the same endpoint refreshes keys. */
export async function saveSubscription(input: PushSubscriptionInput): Promise<void> {
  await prisma.pushSubscription.upsert({
    where: { endpoint: input.endpoint },
    create: {
      endpoint: input.endpoint,
      p256dh: input.keys.p256dh,
      auth: input.keys.auth,
      userId: input.userId ?? null,
      matchId: input.matchId ?? null,
    },
    update: {
      p256dh: input.keys.p256dh,
      auth: input.keys.auth,
      userId: input.userId ?? null,
      matchId: input.matchId ?? null,
    },
  })
}

export async function removeSubscription(endpoint: string, userId?: string): Promise<void> {
  // Ownership-scoped delete: an authenticated caller may only remove their
  // own subscriptions (or legacy rows with no owner). The endpoint URL is
  // itself an unguessable capability, so unauthenticated deletes of
  // ownerless rows remain possible by design.
  await prisma.pushSubscription.deleteMany({
    where: { endpoint, ...(userId ? { OR: [{ userId }, { userId: null }] } : {}) },
  })
}

// In-process dedupe — a persisted ball produces exactly one notification
// attempt per process lifetime. Bounded: entries are cheap strings; the set
// is cleared implicitly on restart (at most one re-send window per deploy).
const notified = new Set<string>()
const MAX_DEDUPE = 5000

function dedupeKey(matchId: string, ball: Ball): string {
  return `${matchId}:${ball.seq}`
}

function buildPayload(match: Match | null, ball: Ball, runs: string, overs: string): string {
  const teams = match ? `${match.teamOne} vs ${match.teamTwo}` : 'Live match'
  return JSON.stringify({
    title: `WICKET! ${teams}`,
    body: `${ball.batter} dismissed by ${ball.bowler}${runs ? ` — ${runs}` : ''} (${overs})`,
    url: '/live',
    tag: `wicket-${ball.matchId}-${ball.seq}`,
  })
}

/**
 * Notify all subscribers of a match that a wicket fell.
 * Called fire-and-forget from the ball broadcast path; never throws.
 */
export async function notifyWicket(matchId: string, ball: Ball): Promise<void> {
  if (!pushEnabled || ball.wickets <= 0) return

  const key = dedupeKey(matchId, ball)
  if (notified.has(key)) return
  notified.add(key)
  if (notified.size > MAX_DEDUPE) {
    // Drop oldest-ish entries — Set iterates in insertion order.
    const it = notified.values()
    for (let i = 0; i < 1000; i++) notified.delete(it.next().value as string)
  }

  try {
    const subs = await prisma.pushSubscription.findMany({
      where: { OR: [{ matchId }, { matchId: null }] },
      select: { id: true, endpoint: true, p256dh: true, auth: true },
    })
    if (subs.length === 0) return

    // Trusted persisted data only: match row + derived score.
    const match = await prisma.match.findUnique({ where: { id: matchId } })
    let runs = ''
    let overs = ''
    try {
      const score = await scoreForMatch(match ?? ({ id: matchId } as Match), prisma)
      const cur = score.current
      if (cur) {
        runs = `${cur.runs}/${cur.wickets}`
        overs = `${cur.oversDisplay} ov`
      }
    } catch {
      /* score context is best-effort */
    }

    const payload = buildPayload(match, ball, runs, overs)
    await Promise.allSettled(
      subs.map(async (sub) => {
        try {
          await webpush.sendNotification(
            { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
            payload,
            { TTL: 300 },
          )
        } catch (err) {
          const status = (err as { statusCode?: number }).statusCode
          if (status === 404 || status === 410) {
            // Subscription expired/revoked — remove it.
            await prisma.pushSubscription.delete({ where: { id: sub.id } }).catch(() => {})
          }
        }
      }),
    )
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('[push] wicket notification failed:', err instanceof Error ? err.message : err)
  }
}
