import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useCatalog } from '@/catalog/catalog-context'
import { MovieActions } from '@/components/movie-actions'
import { MovieCard } from '@/components/movie-card'
import { Poster } from '@/components/poster'
import { ProviderBadges } from '@/components/provider-badge'
import { Ratings } from '@/components/ratings'
import { MovieTitles, primaryTitle } from '@/components/movie-titles'
import { TrailerButton, TrailerDialog } from '@/components/trailer-dialog'
import { CinemaReminder } from '@/components/cinema-reminder'
import { formatLongDate } from '@/lib/format'

export function HomePage() {
  const catalog = useCatalog()
  const [trailerOpen, setTrailerOpen] = useState(false)
  if (catalog.loading && catalog.movies.length === 0) return <PageState title="Cargando la sala…" />
  if (catalog.error) return <PageState title={catalog.error} detail={catalog.detail} onRetry={() => void catalog.refresh()} />
  const hidden = new Set(
    catalog.statuses
      .filter((row) => row.status === 'watched' || row.status === 'not_interested')
      .map((row) => row.movie_id),
  )
  const visibleSuggestions = catalog.todaySuggestions.filter((item) => !hidden.has(item.movie_id))
  const lead = visibleSuggestions[0]
  const movie = lead ? catalog.movies.find((item) => item.id === lead.movie_id) : undefined
  const rest = visibleSuggestions.slice(movie ? 1 : 0)

  return (
    <div>
      <CinemaReminder />
      {movie && lead ? (
        <section className="relative min-h-[78dvh]">
          <div className="absolute inset-0">
            <Poster src={movie.backdrop_url ?? movie.poster_url} title="" className="object-cover" size="hero" eager />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0c0b0a] via-[#0c0b0a]/75 to-[#0c0b0a]/20" />
          </div>
          <div className="relative flex min-h-[78dvh] flex-col justify-end px-3 pt-16 pb-8 md:px-10 md:pb-12">
            <p className="text-xs tracking-[0.22em] text-[var(--gold)] uppercase">
              Sugerencias · {formatLongDate(lead.date)}
            </p>
            <div className="mt-3 max-w-3xl">
              <MovieTitles movie={movie} variant="hero" />
            </div>
            <p className="mt-4 max-w-xl text-lg text-balance text-[var(--cream)]/90">{lead.reason}</p>
            <div className="mt-4">
              <Ratings movie={movie} />
            </div>
            <div className="mt-4">
              <ProviderBadges availability={movie.availability} movie={movie} />
            </div>
            <div className="mt-5 flex flex-wrap gap-2">
              <MovieActions movieId={movie.id} />
              {movie.trailer_url && <TrailerButton onClick={() => setTrailerOpen(true)} />}
              <Link to={`/pelicula/${movie.id}`} className="inline-flex h-11 items-center px-2 text-sm text-[var(--gold)] underline-offset-4 hover:underline">
                Ver ficha
              </Link>
            </div>
          </div>
          <TrailerDialog url={movie.trailer_url} title={primaryTitle(movie)} open={trailerOpen} onOpenChange={setTrailerOpen} />
        </section>
      ) : (
        <section className="px-3 py-16 md:px-10">
          <h1 className="font-serif text-4xl">Hoy no hay sugerencias</h1>
          <p className="mt-3 max-w-lg text-muted-foreground">
            Cuando el Worker cargue una fecha, aparecerán aquí. El catálogo sigue disponible.
          </p>
          <Link to="/catalogo" className="mt-6 inline-flex text-[var(--gold)]">
            Ir al catálogo
          </Link>
        </section>
      )}
      {rest.length > 0 && (
        <section className="px-3 py-8 md:px-10">
          <h2 className="font-serif text-3xl">También hoy</h2>
          <div className="mt-6 grid grid-cols-1 gap-8 sm:grid-cols-2 xl:grid-cols-3">
            {rest.map((item) => {
              const suggested = catalog.movies.find((entry) => entry.id === item.movie_id)
              if (!suggested) return null
              return <MovieCard key={item.movie_id} movie={suggested} reason={item.reason} />
            })}
          </div>
        </section>
      )}
    </div>
  )
}

export function PageState({
  title,
  detail,
  onRetry,
}: {
  title: string
  detail?: string | null
  onRetry?: () => void
}) {
  return (
    <div className="px-3 py-16 md:px-10">
      <h1 className="max-w-xl font-serif text-4xl text-balance">{title}</h1>
      {detail && (
        <details className="mt-4 max-w-xl text-sm text-muted-foreground">
          <summary>Detalle técnico</summary>
          <p className="mt-2 break-words">{detail}</p>
        </details>
      )}
      {onRetry && (
        <button type="button" onClick={onRetry} className="mt-6 text-[var(--gold)]">
          Reintentar
        </button>
      )}
    </div>
  )
}
