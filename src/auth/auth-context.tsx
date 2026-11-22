import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Provider } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import type { SessionUser } from '@/lib/types'

const DEMO_FLAG = 'films.demo'

type AuthValue = {
  ready: boolean
  user: SessionUser | null
  error: string | null
  signIn: (provider: Provider) => Promise<void>
  signInWithGoogleIdToken: (token: string, nonce: string) => Promise<void>
  signOut: () => Promise<void>
  enterDemo: () => void
  exitDemo: () => void
}

const AuthContext = createContext<AuthValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(() => initialDemo())
  const [user, setUser] = useState<SessionUser | null>(() => (initialDemo() ? demoUser() : null))
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return
      if (data.session?.user) {
        localStorage.removeItem(DEMO_FLAG)
        setUser(fromSession(data.session.user))
      }
      setReady(true)
    })
    const { data: subscription } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user) {
        localStorage.removeItem(DEMO_FLAG)
        setUser(fromSession(session.user))
        setReady(true)
        return
      }
      if (localStorage.getItem(DEMO_FLAG) === '1') {
        setUser(demoUser())
      } else {
        setUser(null)
      }
      setReady(true)
    })
    return () => {
      active = false
      subscription.subscription.unsubscribe()
    }
  }, [])

  const signIn = useCallback(async (provider: Provider) => {
    setError(null)
    const next = new URLSearchParams(window.location.search).get('next')
    if (next && next.startsWith('/') && !next.startsWith('//')) sessionStorage.setItem('films.next', next)
    const { error: authError } = await supabase.auth.signInWithOAuth({
      provider,
      options: { redirectTo: `${window.location.origin}/` },
    })
    if (authError) {
      setError(authError.message)
      throw authError
    }
  }, [])

  const signInWithGoogleIdToken = useCallback(async (token: string, nonce: string) => {
    setError(null)
    const { error: authError } = await supabase.auth.signInWithIdToken({
      provider: 'google',
      token,
      nonce,
    })
    if (authError) {
      setError(authError.message)
      throw authError
    }
  }, [])

  const signOut = useCallback(async () => {
    localStorage.removeItem(DEMO_FLAG)
    setUser(null)
    await supabase.auth.signOut()
  }, [])

  const enterDemo = useCallback(() => {
    localStorage.setItem(DEMO_FLAG, '1')
    setUser(demoUser())
    setError(null)
  }, [])

  const exitDemo = useCallback(() => {
    localStorage.removeItem(DEMO_FLAG)
    setUser(null)
  }, [])

  const value = useMemo(
    () => ({ ready, user, error, signIn, signInWithGoogleIdToken, signOut, enterDemo, exitDemo }),
    [ready, user, error, signIn, signInWithGoogleIdToken, signOut, enterDemo, exitDemo],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth fuera de AuthProvider')
  return value
}

function initialDemo(): boolean {
  const params = new URLSearchParams(window.location.search)
  if (params.get('demo') === '1') {
    localStorage.setItem(DEMO_FLAG, '1')
    return true
  }
  return localStorage.getItem(DEMO_FLAG) === '1'
}

function demoUser(): SessionUser {
  return { id: '00000000-0000-4000-8000-00000000d3b0', email: 'ejemplo local', name: 'Usuario', avatarUrl: null, demo: true }
}

function fromSession(user: { id: string; email?: string; user_metadata?: Record<string, unknown> }): SessionUser {
  const meta = user.user_metadata ?? {}
  const full = typeof meta.full_name === 'string' ? meta.full_name : typeof meta.name === 'string' ? meta.name : 'Usuario'
  const picture = typeof meta.avatar_url === 'string' ? meta.avatar_url : typeof meta.picture === 'string' ? meta.picture : null
  return { id: user.id, email: user.email ?? '', name: firstName(full), avatarUrl: picture, demo: false }
}

function firstName(value: string): string {
  const part = value.trim().split(/\s+/)[0]
  return part || 'Usuario'
}
