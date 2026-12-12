import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '@/auth/auth-context'
import { useCatalog } from '@/catalog/catalog-context'
import { MovieCard } from '@/components/movie-card'
import { SignInPrompt } from '@/components/sign-in-prompt'
import { Button } from '@/components/ui/button'
import { PosterGridSkeleton } from '@/components/skeletons'
import { usePrefs } from '@/prefs/prefs-context'
import { householdNote, householdWatchlist, readWatchlistMode, writeWatchlistMode, type WatchlistMode } from '@/lib/household'
import { isAvailableInCountry } from '@/lib/prefs'
import type { WatchStatus } from '@/lib/types'

export function LibraryPage({ status }: { status: WatchStatus }) {
  const { user } = useAuth()
  const catalog = useCatalog()
  const { country, countryName, household } = usePrefs()
  const [needLogin, setNeedLogin] = useState(false)
  const [mode, setMode] = useState<WatchlistMode>(() => readWatchlistMode(typeof localStorage === 'undefined' ? null : localStorage))
  const shared = status === 'watchlist' && household != null && user != null && !user.demo
  const ours = shared && mode === 'ours'
  const householdEntries = useMemo(
    () => (ours && user ? householdWatchlist(catalog.statuses, catalog.partnerStatuses, user.id) : []),
    [catalog.partnerStatuses, catalog.statuses, ours, user],
  )
  const chooseMode = (next: WatchlistMode) => {
    setMode(next)
    writeWatchlistMode(typeof localStorage === 'undefined' ? null : localStorage, next)
  }
  const title = status === 'watched' ? 'Vistas' : 'Para ver'
  if (!user) {
    return (
      <div className="px-3 py-4 md:px-10 md:py-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="font-serif text-4xl">{title}</h1>
        <Link to="/recuento" className="text-sm text-[var(--gold)]">Recuento y para los dos</Link>
      </div>
        <p className="mt-3 max-w-md text-muted-foreground">Inicia sesión para guardar lo que ves y lo que quieres ver.</p>
        <Button type="button" className="mt-6 h-11" onClick={() => setNeedLogin(true)}>
          Inicia sesión para guardar
        </Button>
        <SignInPrompt open={needLogin} onOpenChange={setNeedLogin} />
      </div>
    )
  }
  if (catalog.loading && catalog.movies.length === 0) return <PosterGridSkeleton label="Cargando tu lista" />
  const rows = catalog.statuses
    .filter((row) => row.status === status)
    .sort((a, b) => (b.watched_at ?? b.created_at).localeCompare(a.watched_at ?? a.created_at))
  const nameOf = (id: string) => household?.members.find((member) => member.userId === id)?.name ?? null
  const entryByMovie = new Map(householdEntries.map((entry) => [entry.movieId, entry]))
  const movieIds = ours ? householdEntries.map((entry) => entry.movieId) : rows.map((row) => row.movie_id)
  const movies = movieIds.map((movieId) => catalog.movieFor(movieId)).filter((movie) => movie != null)

  return (
    <div className="px-3 py-4 md:px-10 md:py-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="font-serif text-4xl">{title}</h1>
        <Link to="/recuento" className="text-sm text-[var(--gold)]">Recuento y para los dos</Link>
      </div>
      {shared && (
        <div role="group" aria-label="Qué lista ver" className="mt-4 inline-flex rounded-full border border-border p-1 text-sm">
          {(
            [
              ['ours', 'Del hogar'],
              ['mine', 'Solo la mía'],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={mode === value}
              onClick={() => chooseMode(value)}
              className={
                mode === value
                  ? 'h-9 rounded-full bg-[var(--accent)] px-4 text-[var(--primary-foreground)]'
                  : 'h-9 rounded-full px-4 text-muted-foreground hover:text-foreground'
              }
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {ours && movies.length > 0 && (
        <p className="mt-3 max-w-xl text-sm text-muted-foreground">
          Lo que cualquiera del hogar quiere ver, sin repetir. Desaparece cuando la habéis visto todos.
        </p>
      )}
      {movies.length === 0 ? (
        <p className="mt-4 max-w-md text-muted-foreground">
          {status === 'watched'
            ? 'Todavía no has marcado ninguna como vista.'
            : ours
              ? 'Nadie del hogar tiene nada pendiente. Desde el catálogo, pulsa Para ver.'
              : 'La lista de espera está vacía. Desde el catálogo, pulsa Para ver.'}
        </p>
      ) : (
        <div className="mt-8 grid grid-cols-2 gap-x-3 gap-y-8 sm:grid-cols-3 lg:grid-cols-4">
          {movies.map((movie) => {
            const row = catalog.statusFor(movie.id)
            const available = isAvailableInCountry(movie, country)
            return (
              <div key={movie.id} className="space-y-2">
                <MovieCard
                  movie={movie}
                  reason={
                    [
                      ours ? householdNote(entryByMovie.get(movie.id), user.id, nameOf) : null,
                      !available && status === 'watchlist' ? `No está ahora mismo en ${countryName}` : null,
                    ]
                      .filter(Boolean)
                      .join('. ') || undefined
                  }
                />
                {status === 'watched' && row && (
                  <label className="flex flex-col gap-1 text-xs text-muted-foreground">
                    Vista el
                    <input
                      type="date"
                      value={(row.watched_at ?? row.created_at).slice(0, 10)}
                      onChange={(event) => {
                        const day = event.target.value
                        if (!day) return
                        void catalog.setWatchedAt(movie.id, `${day}T12:00:00.000Z`)
                      }}
                      className="h-10 rounded-lg border border-border bg-card px-2 text-sm text-foreground"
                    />
                  </label>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
