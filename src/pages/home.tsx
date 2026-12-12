import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useCatalog } from '@/catalog/catalog-context'
import { MovieActions } from '@/components/movie-actions'
import { Poster } from '@/components/poster'
import { ProviderBadges } from '@/components/provider-badge'
import { Ratings } from '@/components/ratings'
import { MovieTitles, primaryTitle } from '@/components/movie-titles'
import { TrailerButton, TrailerDialog } from '@/components/trailer-dialog'
import { CinemaReminder } from '@/components/cinema-reminder'
import { HoySwitch } from '@/components/hoy-switch'
import { formatLongDate, todayInLisbon } from '@/lib/format'
import { HeroSkeleton } from '@/components/skeletons'
import { PageState } from '@/components/page-state'

export function HomePage() {
  const catalog = useCatalog()
  const [trailerOpen, setTrailerOpen] = useState(false)
  const [picked, setPicked] = useState<string | null>(null)
  if (catalog.loading && catalog.movies.length === 0) return <HeroSkeleton />
  if (catalog.error && catalog.movies.length === 0) return <PageState title={catalog.error} detail={catalog.detail} onRetry={() => void catalog.refresh()} />
  const hidden = new Set(
    catalog.statuses
      .filter((row) => row.status === 'watched' || row.status === 'not_interested')
      .map((row) => row.movie_id),
  )
  // Las sugerencias del día son un conjunto: se eligen en la tira de pósters y la elegida se ve en grande.
  const picks = catalog.todaySuggestions
    .filter((item) => !hidden.has(item.movie_id))
    .map((item) => ({ item, movie: catalog.movieFor(item.movie_id) }))
    .filter((entry): entry is { item: typeof entry.item; movie: NonNullable<typeof entry.movie> } => entry.movie != null)
  const current = picks.find((entry) => entry.item.movie_id === picked) ?? picks[0]
  const date = current?.item.date ?? catalog.suggestionDate

  return (
    <div>
      <header className="px-3 pt-4 md:px-10 md:pt-8">
        <HoySwitch mode="casa" />
        <h1 className="mt-5 font-serif text-3xl md:text-5xl">{date ? dayTitle(date) : 'Hoy'}</h1>
        {picks.length > 0 && (
          <p className="mt-2 text-muted-foreground">
            {picks.length === 1 ? 'Una sugerencia para esta noche.' : `${picks.length} sugerencias para esta noche. Elige una.`}
          </p>
        )}
      </header>
      {picks.length > 1 && (
        <div role="tablist" aria-label="Sugerencias de hoy" className="mt-4 flex snap-x scroll-px-3 gap-3 overflow-x-auto px-3 py-2 md:scroll-px-10 md:px-10">
          {picks.map(({ item, movie }) => {
            const selected = item.movie_id === current?.item.movie_id
            return (
              <button
                key={item.movie_id}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-label={primaryTitle(movie)}
                onClick={() => setPicked(item.movie_id)}
                className={`w-20 shrink-0 snap-start overflow-hidden rounded-lg transition-opacity md:w-24 ${
                  selected ? 'opacity-100 ring-2 ring-[var(--accent)] ring-offset-2 ring-offset-[var(--background)]' : 'opacity-60 hover:opacity-90'
                }`}
              >
                <div className="aspect-[2/3]">
                  <Poster src={movie.poster_url} title={primaryTitle(movie)} size="thumb" eager />
                </div>
              </button>
            )
          })}
        </div>
      )}
      {current ? (
        <section role="tabpanel" aria-label={primaryTitle(current.movie)} className="relative mt-4 min-h-[60dvh] overflow-hidden md:mx-10 md:rounded-2xl">
          <div className="absolute inset-0">
            <Poster src={current.movie.backdrop_url ?? current.movie.poster_url} title="" className="object-cover" size="hero" eager />
            <div className="absolute inset-0 bg-gradient-to-t from-[var(--sala)] via-[var(--sala)]/75 to-[var(--sala)]/20" />
          </div>
          <div className="relative flex min-h-[60dvh] flex-col justify-end px-3 pt-24 pb-8 md:px-8 md:pb-10">
            <div className="max-w-3xl">
              <MovieTitles movie={current.movie} variant="hero" />
            </div>
            {current.item.reason && <p className="mt-4 max-w-xl text-lg text-balance text-[var(--cream)]/90">{current.item.reason}</p>}
            <div className="mt-4">
              <Ratings movie={current.movie} />
            </div>
            <div className="mt-4">
              <ProviderBadges availability={current.movie.availability} movie={current.movie} summary />
            </div>
            <div className="mt-5 flex flex-wrap gap-2">
              <MovieActions movieId={current.movie.id} />
              {current.movie.trailer_url && <TrailerButton onClick={() => setTrailerOpen(true)} />}
              <Link to={`/pelicula/${current.movie.id}`} className="inline-flex h-11 items-center px-2 text-sm text-[var(--gold)] underline-offset-4 hover:underline">
                Ver ficha
              </Link>
            </div>
          </div>
          <TrailerDialog url={current.movie.trailer_url} title={primaryTitle(current.movie)} open={trailerOpen} onOpenChange={setTrailerOpen} />
        </section>
      ) : (
        <section className="px-3 py-10 md:px-10">
          <p className="max-w-lg text-muted-foreground">
            {catalog.todaySuggestions.length > 0
              ? 'Ya vieron o descartaron las sugerencias de hoy. Mañana llegan más.'
              : 'Hoy todavía no hay sugerencias. El catálogo sigue disponible.'}
          </p>
          <Link to="/catalogo" className="mt-6 inline-flex text-[var(--gold)]">
            Ir al catálogo
          </Link>
        </section>
      )}
      <CinemaReminder />
    </div>
  )
}

function dayTitle(date: string): string {
  const day = new Intl.DateTimeFormat('es-ES', { weekday: 'long', timeZone: 'Europe/Lisbon' }).format(new Date(`${date}T12:00:00Z`))
  const label = `${day} ${formatLongDate(date)}`
  return date === todayInLisbon() ? `Hoy, ${label}` : label.charAt(0).toUpperCase() + label.slice(1)
}
