import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useAuth } from '@/auth/auth-context'
import { ACCENTS, applyAccent, isAccentId, readStoredAccent, type AccentId } from '@/lib/accents'
import { supabase } from '@/lib/supabase'

type AccentValue = {
  id: AccentId
  setAccent: (id: AccentId) => Promise<void>
}

const AccentContext = createContext<AccentValue | null>(null)

export function AccentProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const [id, setId] = useState<AccentId>(() => readStoredAccent())

  useEffect(() => {
    applyAccent(id)
  }, [id])

  useEffect(() => {
    if (!user || user.demo) return
    let active = true
    supabase
      .from('films_profiles')
      .select('accent')
      .eq('user_id', user.id)
      .maybeSingle()
      .then(({ data }) => {
        if (!active || !data || !isAccentId(data.accent)) return
        setId(data.accent)
      })
    return () => {
      active = false
    }
  }, [user])

  const setAccent = useCallback(
    async (next: AccentId) => {
      setId(next)
      applyAccent(next)
      if (!user || user.demo) return
      await supabase.from('films_profiles').upsert({ user_id: user.id, accent: next }, { onConflict: 'user_id' })
    },
    [user],
  )

  const value = useMemo(() => ({ id, setAccent }), [id, setAccent])
  return <AccentContext.Provider value={value}>{children}</AccentContext.Provider>
}

export function useAccent(): AccentValue {
  const value = useContext(AccentContext)
  if (!value) throw new Error('useAccent fuera de AccentProvider')
  return value
}

export { ACCENTS }
