import { useMemo, useState } from 'react'
import { useAuth } from '@/auth/auth-context'
import { useCatalog } from '@/catalog/catalog-context'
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
      <h1 className="font-serif text-4xl">Recuento</h1>
      <p className="mt-2 max-w-lg text-muted-foreground">
        Lo que habéis visto este año. Si estáis en el mismo hogar, también sale lo que os gusta a los dos.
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
            <div className="mt-6 grid grid-cols-2 gap-x-3 gap-y-8 sm:grid-cols-3 lg:grid-cols-5">
              {mine.top.map((row) => (
                <MovieCard key={row.movie.id} movie={row.movie} reason={`Tu nota ${row.rating}/10`} />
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
              Cuando los dos la tengáis en Para ver, o la hayáis puntuado con un 8 o más, aparecerá aquí.
            </p>
          ) : (
            <>
              {sharedList.length > 0 && (
                <div className="mt-6">
                  <h3 className="text-sm tracking-wide text-muted-foreground uppercase">En las dos listas</h3>
                  <div className="mt-4 grid grid-cols-2 gap-x-3 gap-y-8 sm:grid-cols-3 lg:grid-cols-4">
                    {sharedList.map((movie) => (
                      <MovieCard key={movie.id} movie={movie} />
                    ))}
                  </div>
                </div>
              )}
              {sharedLoved.length > 0 && (
                <div className="mt-8">
                  <h3 className="text-sm tracking-wide text-muted-foreground uppercase">Os gustó a los dos</h3>
                  <div className="mt-4 grid grid-cols-2 gap-x-3 gap-y-8 sm:grid-cols-3 lg:grid-cols-4">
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
