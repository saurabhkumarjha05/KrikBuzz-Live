import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { useNavigate } from 'react-router-dom'
import { login as loginRequest, signup as signupRequest } from '../services/auth'
import { AUTH_EXPIRED_EVENT, clearSession, getSession, setSession } from '../lib/session'
import { AuthContext, type AuthContextValue } from './AuthContext'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthContextValue['user']>(() => getSession()?.user ?? null)
  const navigate = useNavigate()

  const login = useCallback(async (credentials: Parameters<AuthContextValue['login']>[0]) => {
    const { token, user: authUser } = await loginRequest(credentials)
    setSession({ token, user: authUser })
    setUser(authUser)
    return authUser
  }, [])

  const signup = useCallback(async (input: Parameters<AuthContextValue['signup']>[0]) => {
    const { token, user: authUser } = await signupRequest(input)
    setSession({ token, user: authUser })
    setUser(authUser)
    return authUser
  }, [])

  const logout = useCallback(() => {
    clearSession()
    setUser(null)
  }, [])

  // The API interceptor clears storage on a 401; mirror that in state and
  // send the user back to login.
  useEffect(() => {
    const onExpired = () => {
      setUser(null)
      navigate('/login', { replace: true })
    }
    window.addEventListener(AUTH_EXPIRED_EVENT, onExpired)
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, onExpired)
  }, [navigate])

  const value = useMemo<AuthContextValue>(
    () => ({ user, isAuthenticated: user !== null, login, signup, logout }),
    [user, login, signup, logout],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
