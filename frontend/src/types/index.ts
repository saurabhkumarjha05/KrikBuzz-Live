// API contract types — mirrors backend/src/services/auth.service.ts.
// Role values are the Prisma enum strings ('FAN' | 'ADMIN'), not lowercase.

export type Role = 'FAN' | 'ADMIN'

export interface User {
  id: string
  email: string
  name: string
  role: Role
  createdAt: string
}

// POST /api/auth/signup and /api/auth/login both return this shape.
export interface AuthResponse {
  token: string
  user: User
}

export interface ApiError {
  message: string
  code?: string
}
