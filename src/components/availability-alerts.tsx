import { useEffect, useMemo, useState } from 'react'
import { BellIcon } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAuth } from '@/auth/auth-context'
import { useCatalog } from '@/catalog/catalog-context'
import { usePrefs } from '@/prefs/prefs-context'
import { supabase } from '@/lib/supabase'
import { providerLabel } from '@/lib/providers'
import { primaryTitle } from '@/components/movie-titles'
import type { AvailabilityChange } from '@/lib/types'

export function AvailabilityAlerts() {
  const { user } = useAuth()
  const catalog = useCatalog()
  const { country, providerNames } = usePrefs()
  const [open, setOpen] = useState(false)
  const [changes, setChanges] = useState<AvailabilityChange[]>([])

  useEffect(() => {
    let active = true
    void loadChanges(country).then((data) => {
      if (active) setChanges(data)
    })
    return () => {
      active = false
    }
  }, [country])

  const watchlist = useMemo(
    () => new Set(catalog.statuses.filter((row) => row.status === 'watchlist').map((row) => row.movie_id)),
    [catalog.statuses],
  )
  const items = changes
    .map((change) => {
      const movie = catalog.movieFor(change.movie_id)
      if (!movie) return null
      const onList = watchlist.has(change.movie_id)
      return { change, movie, onList }
    })
    .filter((row): row is NonNullable<typeof row> => row != null)
    .filter((row) => row.onList || row.change.change === 'arrived')
    .slice(0, 12)

  const unread = items.filter((row) => row.onList).length
  if (!user || items.length === 0) return null

  return (
    <div className="relative">
      <button
        type="button"
        className="relative inline-flex size-11 items-center justify-center rounded-full text-[var(--cream)]"
        aria-label="Avisos de catálogo"
        onClick={() => setOpen((value) => !value)}
      >
        <BellIcon className="size-5" />
        {unread > 0 && <span className="absolute top-2 right-2 size-2 rounded-full bg-[var(--accent)]" />}
      </button>
      {open && (
        <div className="absolute right-0 z-40 mt-2 w-80 rounded-xl border border-border bg-[#141210] p-3 shadow-2xl">
          <p className="text-xs tracking-wide text-muted-foreground uppercase">Cambios en tu país</p>
          <p className="mt-1 text-xs text-muted-foreground">
            No hay fecha de salida anticipada; «Ya no está» aparece en cuanto desaparece de TMDB.
          </p>
          <ul className="mt-3 max-h-80 space-y-2 overflow-y-auto">
            {items.map(({ change, movie, onList }) => (
              <li key={change.id}>
                <Link to={`/pelicula/${movie.id}`} className="block rounded-lg p-2 hover:bg-white/5" onClick={() => setOpen(false)}>
                  <p className="text-sm text-[var(--cream)]">{primaryTitle(movie)}</p>
                  <p className="text-xs text-muted-foreground">
                    {change.change === 'arrived' ? 'Acaba de llegar' : 'Ya no está'}
                    {' · '}
                    {providerLabel(change.provider, providerNames[change.provider])}
                    {onList ? ' · En Para ver' : ''}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

// La campana se pinta dos veces (barra lateral en escritorio, cabecera en móvil). Una sola petición por país
// y como mucho cada 10 minutos.
const CHANGES_TTL_MS = 10 * 60 * 1000
const changesCache = new Map<string, { at: number; promise: Promise<AvailabilityChange[]> }>()

function loadChanges(country: string): Promise<AvailabilityChange[]> {
  const cached = changesCache.get(country)
  if (cached && Date.now() - cached.at < CHANGES_TTL_MS) return cached.promise
  const promise = Promise.resolve(
    supabase
      .from('films_availability_changes')
      .select('id, movie_id, country, provider, type, change, detected_at')
      .eq('country', country)
      .order('detected_at', { ascending: false })
      .limit(40),
  ).then(({ data, error }) => {
    if (error) {
      changesCache.delete(country)
      return []
    }
    return (data ?? []) as AvailabilityChange[]
  })
  changesCache.set(country, { at: Date.now(), promise })
  return promise
}
