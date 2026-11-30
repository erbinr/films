import { useState } from 'react'
import { useAuth } from '@/auth/auth-context'
import { useCatalog } from '@/catalog/catalog-context'
import { MovieCard } from '@/components/movie-card'
import { SignInPrompt } from '@/components/sign-in-prompt'
import { Button } from '@/components/ui/button'
import { PageState } from '@/pages/home'
import { usePrefs } from '@/prefs/prefs-context'
import { isAvailableInCountry } from '@/lib/prefs'
import type { WatchStatus } from '@/lib/types'

export function LibraryPage({ status }: { status: WatchStatus }) {
  const { user } = useAuth()
  const catalog = useCatalog()
  const { country, countryName } = usePrefs()
  const [needLogin, setNeedLogin] = useState(false)
  const title = status === 'watched' ? 'Vistas' : 'Para ver'
  if (!user) {
    return (
      <div className="px-3 py-4 md:px-10 md:py-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="font-serif text-4xl">{title}</h1>
        <a href="/recuento" className="text-sm text-[var(--gold)]">Recuento y para los dos</a>
      </div>
        <p className="mt-3 max-w-md text-muted-foreground">Inicia sesión para guardar lo que ves y lo que quieres ver.</p>
        <Button type="button" className="mt-6 h-11" onClick={() => setNeedLogin(true)}>
          Inicia sesión para guardar
        </Button>
        <SignInPrompt open={needLogin} onOpenChange={setNeedLogin} />
      </div>
    )
  }
  if (catalog.loading && catalog.movies.length === 0) return <PageState title="Cargando tu lista…" />
  const rows = catalog.statuses
    .filter((row) => row.status === status)
    .sort((a, b) => (b.watched_at ?? b.created_at).localeCompare(a.watched_at ?? a.created_at))
  const movies = rows
    .map((row) => catalog.movies.find((movie) => movie.id === row.movie_id))
    .filter((movie) => movie != null)

  return (
    <div className="px-3 py-4 md:px-10 md:py-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="font-serif text-4xl">{title}</h1>
        <a href="/recuento" className="text-sm text-[var(--gold)]">Recuento y para los dos</a>
      </div>
      {movies.length === 0 ? (
        <p className="mt-4 max-w-md text-muted-foreground">
          {status === 'watched'
            ? 'Todavía no has marcado ninguna como vista.'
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
                  reason={!available && status === 'watchlist' ? `No está ahora mismo en ${countryName}` : undefined}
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
