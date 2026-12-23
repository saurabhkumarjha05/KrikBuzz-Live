import type { User } from '../types'

// Session persistence — sessionStorage (not localStorage) so the JWT does
// not outlive the browser tab. The backend issues a single bearer token with
// no refresh endpoint, so token + user are stored together and restored
// synchronously on app init.

const STORAGE_KEY = 'krikbuzz.session.v1'

export interface StoredSession {
  token: string
  user: User
}

/** Dispatched on window when the API rejects a request with 401. */
export const AUTH_EXPIRED_EVENT = 'krikbuzz:auth-expired'

export function getSession(): StoredSession | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as StoredSession
    if (typeof parsed?.token !== 'string' || typeof parsed?.user?.id !== 'string') {
      clearSession()
      return null
    }
    return parsed
  } catch {
    return null
  }
}

export function setSession(session: StoredSession): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session))
  } catch {
    // Storage unavailable (private mode/quota) — session stays in memory only.
  }
}

export function clearSession(): void {
  try {
    sessionStorage.removeItem(STORAGE_KEY)
  } catch {
    /* storage unavailable */
  }
}
