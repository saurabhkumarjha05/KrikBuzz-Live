// Authentication service — signup, login, JWT issuance.
// Security rules:
//  - passwords are bcrypt-hashed (cost 12), never stored or returned plaintext
//  - public signup always assigns role FAN; role is never taken from input
//  - login failures return one generic error regardless of cause
//  - the serialized user never includes hashedPassword

import bcrypt from 'bcrypt'
import jwt, { type SignOptions } from 'jsonwebtoken'
import { prisma } from '../config/database.js'
import { env } from '../config/env.js'
import { AppError } from '../utils/AppError.js'
import type { User } from '../generated/prisma/client.js'
import type { UserRole } from '../generated/prisma/enums.js'

const BCRYPT_ROUNDS = 12
const GENERIC_AUTH_ERROR = 'Invalid email or password'
// Valid-format dummy hash so unknown-email logins take the same bcrypt path.
const DUMMY_HASH = await bcrypt.hash('timing-equalizer', BCRYPT_ROUNDS)

export interface AuthUser {
  id: string
  email: string
  name: string
  role: UserRole
  createdAt: Date
}

export interface AuthResult {
  token: string
  user: AuthUser
}

function serializeUser(user: User): AuthUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    createdAt: user.createdAt,
  }
}

function signToken(user: User): string {
  return jwt.sign(
    { sub: user.id, role: user.role },
    env.JWT_SECRET,
    { expiresIn: env.JWT_EXPIRES_IN as SignOptions['expiresIn'] },
  )
}

export async function signup(input: {
  email: string
  password: string
  name: string
}): Promise<AuthResult> {
  const email = input.email.trim().toLowerCase()
  const hashedPassword = await bcrypt.hash(input.password, BCRYPT_ROUNDS)

  let user: User
  try {
    user = await prisma.user.create({
      data: {
        email,
        name: input.name.trim(),
        hashedPassword,
        role: 'FAN', // public signups can never self-assign a role
      },
    })
  } catch (err) {
    if (
      typeof err === 'object' &&
      err !== null &&
      'code' in err &&
      (err as { code?: string }).code === 'P2002'
    ) {
      throw new AppError(409, 'EMAIL_TAKEN', 'An account with this email already exists')
    }
    throw err
  }

  return { token: signToken(user), user: serializeUser(user) }
}

export async function login(input: {
  email: string
  password: string
}): Promise<AuthResult> {
  const email = input.email.trim().toLowerCase()
  const user = await prisma.user.findUnique({ where: { email } })

  // Always run bcrypt.compare to keep timing uniform for unknown emails.
  const hash = user?.hashedPassword ?? DUMMY_HASH
  const passwordOk = await bcrypt.compare(input.password, hash)

  if (!user || !passwordOk) {
    throw new AppError(401, 'INVALID_CREDENTIALS', GENERIC_AUTH_ERROR)
  }

  return { token: signToken(user), user: serializeUser(user) }
}
