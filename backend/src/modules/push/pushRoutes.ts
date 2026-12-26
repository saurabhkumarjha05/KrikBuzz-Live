import { Router } from 'express'
import { z } from 'zod'
import { AppError } from '../../utils/AppError.js'
import { requireAuth } from '../../middleware/auth.js'
import {
  getVapidPublicKey,
  pushEnabled,
  removeSubscription,
  saveSubscription,
} from './pushService.js'

export const pushRouter = Router()

const subscribeBody = z.object({
  endpoint: z.string().url().max(2048),
  keys: z.object({
    p256dh: z.string().min(1).max(512),
    auth: z.string().min(1).max(512),
  }),
  matchId: z.string().max(128).optional(),
})

const unsubscribeBody = z.object({
  endpoint: z.string().url().max(2048),
})

// GET /api/push/vapid-key — public key only; the private key never leaves
// the server. Clients need this to call pushManager.subscribe().
pushRouter.get('/vapid-key', (_req, res) => {
  const key = getVapidPublicKey()
  if (!key) {
    res.json({ enabled: false })
    return
  }
  res.json({ enabled: true, publicKey: key })
})

// POST /api/push/subscribe — store a PushSubscription. No auth: the
// endpoint URL itself is the unguessable capability.
pushRouter.post('/subscribe', requireAuth, async (req, res, next) => {
  try {
    if (!pushEnabled) {
      throw new AppError(503, 'PUSH_DISABLED', 'Push notifications are not configured')
    }
    const body = subscribeBody.parse(req.body)
    await saveSubscription({ ...body, userId: req.user!.id })
    res.status(201).json({ subscribed: true })
  } catch (err) {
    next(err)
  }
})

// DELETE /api/push/subscribe — remove a subscription by endpoint.
pushRouter.delete('/subscribe', requireAuth, async (req, res, next) => {
  try {
    const body = unsubscribeBody.parse(req.body ?? {})
    await removeSubscription(body.endpoint, req.user!.id)
    res.json({ subscribed: false })
  } catch (err) {
    next(err)
  }
})
