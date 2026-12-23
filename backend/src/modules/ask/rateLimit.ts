// Per-IP rolling-window rate limiter for Ask the Match (guest endpoint).
//
// IMPORTANT: in-memory, PROCESS-LOCAL — same caveat as chat rate limiting.
// A shared store (e.g. Redis) is required for multi-instance deployments.

import type { NextFunction, Request, Response } from 'express'
import { AppError } from '../../utils/AppError.js'

export const ASK_RATE_LIMIT = 10
export const ASK_RATE_WINDOW_MS = 60_000

const hits = new Map<string, number[]>()

/** Returns true if the IP may ask; records the attempt atomically. */
export function checkAskRateLimit(ip: string, now = Date.now()): boolean {
  const windowStart = now - ASK_RATE_WINDOW_MS
  const timestamps = (hits.get(ip) ?? []).filter((t) => t > windowStart)

  if (timestamps.length >= ASK_RATE_LIMIT) {
    hits.set(ip, timestamps)
    return false
  }

  timestamps.push(now)
  hits.set(ip, timestamps)
  return true
}

/** Express middleware — guest endpoint, keyed by client IP. */
export function askRateLimit(req: Request, _res: Response, next: NextFunction): void {
  const ip = req.ip ?? 'unknown'
  if (!checkAskRateLimit(ip)) {
    next(new AppError(429, 'RATE_LIMITED', 'Too many questions — slow down'))
    return
  }
  next()
}

/** Test helper — clears all rate-limit state. */
export function clearAskRateLimits(): void {
  hits.clear()
}
