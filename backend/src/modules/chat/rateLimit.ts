// Per-user rolling-window rate limiter for chat.
//
// IMPORTANT: this is an in-memory, PROCESS-LOCAL limiter. It correctly
// prevents a single user from exceeding 5 messages / 10 s within one
// backend process (check-and-record is synchronous, so concurrent requests
// cannot interleave past the limit). When deploying multiple backend
// instances a shared store (e.g. Redis) is REQUIRED — document this in
// deployment notes.

import type { NextFunction, Request, Response } from 'express'
import { AppError } from '../../utils/AppError.js'

export const CHAT_RATE_LIMIT = 5
export const CHAT_RATE_WINDOW_MS = 10_000

const hits = new Map<string, number[]>()

/** Returns true if the user may send; records the attempt atomically. */
export function checkChatRateLimit(userId: string, now = Date.now()): boolean {
  const windowStart = now - CHAT_RATE_WINDOW_MS
  const timestamps = (hits.get(userId) ?? []).filter((t) => t > windowStart)

  if (timestamps.length >= CHAT_RATE_LIMIT) {
    hits.set(userId, timestamps)
    return false
  }

  timestamps.push(now)
  hits.set(userId, timestamps)
  return true
}

/** Express middleware — must run AFTER requireAuth. */
export function chatRateLimit(req: Request, _res: Response, next: NextFunction): void {
  const userId = req.user?.id
  if (!userId) {
    next(new AppError(401, 'UNAUTHORIZED', 'Authentication required'))
    return
  }
  if (!checkChatRateLimit(userId)) {
    next(new AppError(429, 'RATE_LIMITED', 'Too many messages — slow down'))
    return
  }
  next()
}

/** Test helper — clears all rate-limit state. */
export function clearChatRateLimits(): void {
  hits.clear()
}
