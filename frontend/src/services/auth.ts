import { AxiosError } from 'axios'
import api from '../lib/api'
import type { AuthResponse } from '../types'

export interface Credentials {
  email: string
  password: string
}

export interface SignupInput extends Credentials {
  name: string
}

/** Normalized API failure — never contains the token or request payload. */
export class AuthRequestError extends Error {
  readonly status: number
  readonly code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.name = 'AuthRequestError'
    this.status = status
    this.code = code
  }
}

function toAuthError(err: unknown): AuthRequestError {
  if (err instanceof AxiosError && err.response) {
    const body = err.response.data as { error?: { code?: string; message?: string } } | undefined
    return new AuthRequestError(
      err.response.status,
      body?.error?.code ?? 'UNKNOWN',
      body?.error?.message ?? 'Something went wrong. Please try again.',
    )
  }
  return new AuthRequestError(0, 'NETWORK_ERROR', 'Cannot reach the server. Check your connection.')
}

export async function login(credentials: Credentials): Promise<AuthResponse> {
  try {
    const { data } = await api.post<AuthResponse>('/auth/login', credentials)
    return data
  } catch (err) {
    throw toAuthError(err)
  }
}

export async function signup(input: SignupInput): Promise<AuthResponse> {
  try {
    const { data } = await api.post<AuthResponse>('/auth/signup', input)
    return data
  } catch (err) {
    throw toAuthError(err)
  }
}
