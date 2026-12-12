import { useEffect, useState } from 'react'
import { useAuth } from '@/auth/auth-context'
import { useCatalog } from '@/catalog/catalog-context'
import { supabase } from '@/lib/supabase'
import { localWrapped, parseWrapped, type Wrapped } from '@/lib/wrapped'

type State = { key: string; wrapped: Wrapped | null; error: string | null }

// Recuento del año desde films_wrapped (solo cuenta los visionados apuntados con «La vi hoy» o «La vi en el cine»).
export function useWrapped(year: number, scope: 'me' | 'household'): { wrapped: Wrapped | null; loading: boolean; error: string | null } {
  const { user } = useAuth()
  const catalog = useCatalog()
  const key = `${user?.id ?? ''}|${year}|${scope}`
  const [state, setState] = useState<State>({ key: '', wrapped: null, error: null })
  const demo = Boolean(user?.demo)

  useEffect(() => {
    if (!user || demo) return
    let active = true
    void supabase.rpc('films_wrapped', { p_year: year, p_scope: scope }).then(({ data, error }) => {
      if (!active) return
      setState(error ? { key, wrapped: null, error: 'No se pudo armar el recuento.' } : { key, wrapped: parseWrapped(data, year), error: null })
    })
    return () => {
      active = false
    }
  }, [demo, key, scope, user, year])

  if (!user) return { wrapped: null, loading: false, error: null }
  if (demo) return { wrapped: localWrapped(catalog.movies, catalog.statuses, year), loading: false, error: null }
  return state.key === key ? { wrapped: state.wrapped, loading: false, error: state.error } : { wrapped: null, loading: true, error: null }
}
