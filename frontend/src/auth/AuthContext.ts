import { createContext, useContext } from 'react'
import type { User } from '../types'
import type { Credentials, SignupInput } from '../services/auth'

export interface AuthContextValue {
  /** Authenticated user, or null for guests. Restored from sessionStorage. */
  user: User | null
  isAuthenticated: boolean
  login: (credentials: Credentials) => Promise<User>
  signup: (input: SignupInput) => Promise<User>
  logout: () => void
}

export const AuthContext = createContext<AuthContextValue | null>(null)

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within <AuthProvider>')
  return ctx
}
