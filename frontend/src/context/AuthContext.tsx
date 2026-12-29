import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { api, setCsrfToken, setUnauthorizedHandler } from '../api/client'
import type { User } from '../types/api'

interface AuthContextValue {
  user: User | null
  loading: boolean
  login: (email: string, password: string) => Promise<void>
  register: (name: string, email: string, password: string) => Promise<void>
  logout: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)

  const clearLocalSession = useCallback(() => {
    setCsrfToken(null)
    setUser(null)
  }, [])

  useEffect(() => {
    // Clean up any legacy demo token from localStorage if present
    try {
      localStorage.removeItem('docshare.session')
    } catch {
      // Ignore storage access errors
    }

    setUnauthorizedHandler(clearLocalSession)

    let active = true
    api
      .me()
      .then((session) => {
        if (!active) return
        setCsrfToken(session.csrf_token)
        setUser(session.user)
      })
      .catch(() => {
        if (!active) return
        clearLocalSession()
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
      setUnauthorizedHandler(null)
    }
  }, [clearLocalSession])

  const login = useCallback(async (email: string, password: string) => {
    const session = await api.login({ email, password })
    setCsrfToken(session.csrf_token)
    setUser(session.user)
  }, [])

  const register = useCallback(async (name: string, email: string, password: string) => {
    const session = await api.register({ name, email, password })
    setCsrfToken(session.csrf_token)
    setUser(session.user)
  }, [])

  const logout = useCallback(async () => {
    try {
      await api.logout()
    } catch {
      // Even if session was already expired/revoked, clear client state
    } finally {
      clearLocalSession()
    }
  }, [clearLocalSession])

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      loading,
      login,
      register,
      logout,
    }),
    [user, loading, login, register, logout],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider')
  }
  return ctx
}
