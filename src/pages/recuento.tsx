import { formatRating } from '@/lib/format'
import { useMemo, useState } from 'react'
import { useAuth } from '@/auth/auth-context'
import { useCatalog } from '@/catalog/catalog-context'
import { ListasTabs } from '@/components/listas-tabs'
import { MovieCard } from '@/components/movie-card'
import { usePrefs } from '@/prefs/prefs-context'
import { buildRecuento, recuentoPeriods } from '@/lib/recuento'
import { bothLoved, bothWatchlists } from '@/lib/household'

export function RecuentoPage() {
  const { user } = useAuth()
  const catalog = useCatalog()
  const { household } = usePrefs()
  const periods = recuentoPeriods()
  const [index, setIndex] = useState(0)
  const period = periods[index] ?? periods[0]
  const mine = useMemo(
    () => (period ? buildRecuento(catalog.movies, catalog.statuses, period) : null),
    [catalog.movies, catalog.statuses, period],
  )
  const partner = useMemo(
    () => (period && household ? buildRecuento(catalog.movies, catalog.partnerStatuses, period) : null),
    [catalog.movies, catalog.partnerStatuses, household, period],
  )
  const sharedList = household ? bothWatchlists(catalog.browseMovies, catalog.statuses, catalog.partnerStatuses) : []
  const sharedLoved = household ? bothLoved(catalog.movies, catalog.statuses, catalog.partnerStatuses) : []

  return (
    <div className="px-3 py-4 md:px-10 md:py-6">
      <h1 className="sr-only">Recuento</h1>
      <ListasTabs />
      <p className="mt-5 max-w-lg text-muted-foreground">
        Lo que vieron este año. Si están en el mismo hogar, también sale lo que les gusta a los dos.
      </p>
      {periods.length > 1 && (
        <div className="mt-4 flex gap-2">
          {periods.map((item, itemIndex) => (
            <button
              key={item.label}
              type="button"
              onClick={() => setIndex(itemIndex)}
              className={`h-10 rounded-full px-4 text-sm ${index === itemIndex ? 'bg-[var(--accent)] text-[#1a140c]' : 'bg-card text-muted-foreground'}`}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
      {mine && (
        <section className="mt-8">
          <h2 className="font-serif text-3xl">{period?.label}</h2>
          <p className="mt-2 text-muted-foreground">
            {user ? 'Tú: ' : ''}
            {mine.count} {mine.count === 1 ? 'película' : 'películas'}
            {mine.average != null ? ` · nota media ${mine.average}` : ''}
          </p>
          {partner && household && (
            <p className="mt-1 text-muted-foreground">
              La otra persona: {partner.count} {partner.count === 1 ? 'película' : 'películas'}
              {partner.average != null ? ` · nota media ${partner.average}` : ''}
            </p>
          )}
          {mine.top.length > 0 && (
            <div className="mt-6 grid grid-cols-3 gap-x-2.5 gap-y-6 sm:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
              {mine.top.map((row) => (
                <MovieCard key={row.movie.id} movie={row.movie} reason={`Tu nota ${formatRating(row.rating)}`} />
              ))}
            </div>
          )}
        </section>
      )}
      {household && (
        <section className="mt-12">
          <h2 className="font-serif text-3xl">Para los dos</h2>
          {sharedList.length === 0 && sharedLoved.length === 0 ? (
            <p className="mt-3 max-w-lg text-muted-foreground">
              Cuando los dos la tengan en Para ver, o la hayan calificado con 8 o más, aparecerá aquí.
            </p>
          ) : (
            <>
              {sharedList.length > 0 && (
                <div className="mt-6">
                  <h3 className="text-sm font-medium text-muted-foreground">En las dos listas</h3>
                  <div className="mt-4 grid grid-cols-3 gap-x-2.5 gap-y-6 sm:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
                    {sharedList.map((movie) => (
                      <MovieCard key={movie.id} movie={movie} />
                    ))}
                  </div>
                </div>
              )}
              {sharedLoved.length > 0 && (
                <div className="mt-8">
                  <h3 className="text-sm font-medium text-muted-foreground">Les gustó a los dos</h3>
                  <div className="mt-4 grid grid-cols-3 gap-x-2.5 gap-y-6 sm:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
                    {sharedLoved.map((movie) => (
                      <MovieCard key={movie.id} movie={movie} />
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      )}
    </div>
  )
}
