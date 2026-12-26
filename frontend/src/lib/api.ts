import axios, { AxiosError } from 'axios'
import { AUTH_EXPIRED_EVENT, clearSession, getSession } from './session'

// VITE_API_URL may be a bare origin (https://api.example.com) or already
// include the /api mount path. Normalize so service calls like
// api.get('/matches') always resolve under /api in production.
const rawBaseUrl = ((import.meta.env.VITE_API_URL as string | undefined) ?? '/api').replace(
  /\/+$/,
  '',
)
const apiBaseUrl =
  /^https?:\/\//.test(rawBaseUrl) && !rawBaseUrl.endsWith('/api')
    ? `${rawBaseUrl}/api`
    : rawBaseUrl || '/api'

const api = axios.create({
  baseURL: apiBaseUrl,
  headers: {
    'Content-Type': 'application/json',
  },
})

// Attach the stored bearer token to every request when a session exists.
api.interceptors.request.use((config) => {
  const session = getSession()
  if (session) {
    config.headers.Authorization = `Bearer ${session.token}`
  }
  return config
})

// A 401 on an authenticated request means the token is expired/invalid:
// clear the stored session and notify AuthProvider (which redirects to
// /login). Requests that never carried a token (public endpoints, failed
// logins) are left alone to avoid wiping a valid session.
api.interceptors.response.use(
  (response) => response,
  (error: AxiosError) => {
    const status = error.response?.status
    const hadToken = Boolean(error.config?.headers?.Authorization)
    if (status === 401 && hadToken) {
      clearSession()
      window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT))
    }
    return Promise.reject(error)
  },
)

export default api
