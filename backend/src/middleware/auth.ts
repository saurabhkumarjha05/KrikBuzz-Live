// Authentication & authorization middleware.
//
// requireAuth: verifies the JWT signature/expiry and attaches the token's
// user id + role claim to req.user. Client-supplied identity is never trusted.
//
// requireRole: re-reads the user's role from the database on every request,
// so role changes take effect immediately and ADMIN access is always
// DB-backed — never derived from the JWT claim alone.

import type { RequestHandler } from 'express'
import jwt from 'jsonwebtoken'
import { prisma } from '../config/database.js'
import { env } from '../config/env.js'
import { AppError } from '../utils/AppError.js'
import type { UserRole } from '../generated/prisma/enums.js'

declare module 'express-serve-static-core' {
  interface Request {
    user?: { id: string; role: UserRole }
  }
}

interface JwtPayload {
  sub: string
  role: UserRole
}

export const requireAuth: RequestHandler = (req, _res, next) => {
  const header = req.headers.authorization
  const token = header?.startsWith('Bearer ') ? header.slice(7) : null

  if (!token) {
    next(new AppError(401, 'UNAUTHORIZED', 'Authentication required'))
    return
  }

  try {
    const payload = jwt.verify(token, env.JWT_SECRET) as JwtPayload
    if (!payload.sub) throw new Error('missing sub')
    req.user = { id: payload.sub, role: payload.role }
    next()
  } catch {
    next(new AppError(401, 'INVALID_TOKEN', 'Invalid or expired token'))
  }
}

export function requireRole(...roles: UserRole[]): RequestHandler {
  return async (req, res, next) => {
    try {
      if (!req.user) {
        next(new AppError(401, 'UNAUTHORIZED', 'Authentication required'))
        return
      }

      // DB-backed role check — the JWT claim is only a hint.
      const dbUser = await prisma.user.findUnique({
        where: { id: req.user.id },
        select: { id: true, role: true },
      })

      if (!dbUser) {
        next(new AppError(401, 'UNAUTHORIZED', 'Account no longer exists'))
        return
      }

      if (!roles.includes(dbUser.role)) {
        next(new AppError(403, 'FORBIDDEN', 'Insufficient permissions'))
        return
      }

      req.user.role = dbUser.role
      next()
    } catch (err) {
      next(err)
    }
  }
}
