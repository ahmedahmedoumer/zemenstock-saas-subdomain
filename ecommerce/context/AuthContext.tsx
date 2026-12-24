'use client'

import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { api, type CustomerInfo, type RegisterPayload } from '@/lib/api'

interface AuthState {
  customer: CustomerInfo | null
  token: string | null
  loading: boolean
}

interface AuthContextValue extends AuthState {
  login:    (login: string, password: string) => Promise<void>
  register: (data: RegisterPayload) => Promise<void>
  logout:   () => Promise<void>
  refresh:  () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

const TOKEN_KEY = 'storefront_token'

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AuthState>({ customer: null, token: null, loading: true })

  // Restore session from localStorage
  useEffect(() => {
    const token = localStorage.getItem(TOKEN_KEY)
    if (!token) {
      setState(s => ({ ...s, loading: false }))
      return
    }
    api.auth.me(token)
      .then(({ customer }) => setState({ customer, token, loading: false }))
      .catch(() => {
        localStorage.removeItem(TOKEN_KEY)
        setState({ customer: null, token: null, loading: false })
      })
  }, [])

  const login = useCallback(async (login: string, password: string) => {
    const { token, customer } = await api.auth.login({ login, password })
    localStorage.setItem(TOKEN_KEY, token)
    setState({ customer, token, loading: false })
  }, [])

  const register = useCallback(async (data: Parameters<typeof api.auth.register>[0]) => {
    const { token, customer } = await api.auth.register(data)
    localStorage.setItem(TOKEN_KEY, token)
    setState({ customer, token, loading: false })
  }, [])

  const logout = useCallback(async () => {
    const token = state.token
    setState({ customer: null, token: null, loading: false })
    localStorage.removeItem(TOKEN_KEY)
    if (token) {
      await api.auth.logout(token).catch(() => {})
    }
  }, [state.token])

  const refresh = useCallback(async () => {
    const token = state.token
    if (!token) return
    const { customer } = await api.auth.me(token)
    setState(s => ({ ...s, customer }))
  }, [state.token])

  return (
    <AuthContext.Provider value={{ ...state, login, register, logout, refresh }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>')
  return ctx
}
