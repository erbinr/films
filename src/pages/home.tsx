import { Link, Navigate, useSearchParams } from 'react-router-dom'
import { useCatalog } from '@/catalog/catalog-context'
import { Cartelera } from '@/components/cartelera'
import { FactsLine, ScoresLine, WatchTag } from '@/components/data-line'
import { HoyFeature, TrailerCta } from '@/components/hoy-feature'
import { HoySwitch } from '@/components/hoy-switch'
import { MovieTitles, primaryTitle } from '@/components/movie-titles'
import { PosterReveal } from '@/components/poster-reveal'
import { PageState } from '@/components/page-state'
import { HoySkeleton } from '@/components/skeletons'
import { Synopsis } from '@/components/synopsis'
import { formatLongDate, todayInLisbon } from '@/lib/format'
import { readHoyMode } from '@/lib/hoy-mode'
import { usePrefs } from '@/prefs/prefs-context'

export function HomePage() {
  const catalog = useCatalog()
  const { country } = usePrefs()
  const [params, setParams] = useSearchParams()
  if (country === 'PT' && readHoyMode() === 'cine') return <Navigate to="/cinema" replace />
  if (catalog.loading && catalog.movies.length === 0) return <HoySkeleton />
  if (catalog.error && catalog.movies.length === 0) return <PageState title={catalog.error} detail={catalog.detail} onRetry={() => void catalog.refresh()} />
  const hidden = new Set(
    catalog.statuses
      .filter((row) => row.status === 'watched' || row.status === 'not_interested')
      .map((row) => row.movie_id),
  )
  // Las sugerencias del día son la cartelera de casa: se elige arriba y la elegida se ve debajo.
  const picks = catalog.todaySuggestions
    .filter((item) => !hidden.has(item.movie_id))
    .map((item) => ({ item, movie: catalog.movieFor(item.movie_id) }))
    .filter((entry): entry is { item: typeof entry.item; movie: NonNullable<typeof entry.movie> } => entry.movie != null)
  const current = picks.find((entry) => entry.item.movie_id === params.get('p')) ?? picks[0]
  const date = current?.item.date ?? catalog.suggestionDate

  return (
    <div className="px-3 pt-4 pb-10 md:px-10 md:pt-8">
      <h1 className="sr-only">{date ? dayTitle(date) : 'Hoy'}</h1>
      <HoySwitch mode="casa" />
      <Cartelera
        label="Sugerencias de hoy"
        items={picks.map(({ movie }) => ({ id: movie.id, title: primaryTitle(movie), poster: movie.poster_url }))}
        selected={current?.movie.id ?? null}
        onSelect={(id) => setParams({ p: id }, { replace: true })}
      />
      {current ? (
        <div className="max-w-3xl">
          <HoyFeature label={primaryTitle(current.movie)} poster={<PosterReveal key={current.movie.id} movie={current.movie} eager />}>
            <MovieTitles movie={current.movie} variant="cinema" />
            <FactsLine movie={current.movie} />
            <ScoresLine movie={current.movie} />
            <div className="mt-0.5">
              <WatchTag movie={current.movie} withProvider />
            </div>
          </HoyFeature>
          <TrailerCta url={current.movie.trailer_url} title={primaryTitle(current.movie)} href={`/pelicula/${current.movie.id}`} />
          {current.item.reason && <p className="mt-4 font-serif text-lg leading-snug text-pretty text-[var(--cream)]">{current.item.reason}</p>}
          {current.movie.overview && <Synopsis key={current.movie.id} text={current.movie.overview} lines={4} className="mt-3" />}
        </div>
      ) : (
        <section className="py-10">
          <p className="max-w-lg text-muted-foreground">
            {catalog.todaySuggestions.length > 0
              ? 'Ya vieron o descartaron las sugerencias de hoy. Mañana llegan más.'
              : 'Hoy todavía no hay sugerencias. El catálogo sigue disponible.'}
          </p>
          <Link to="/catalogo" className="mt-6 inline-flex text-[var(--accent)]">
            Ir al catálogo
          </Link>
        </section>
      )}
    </div>
  )
}

function dayTitle(date: string): string {
  const day = new Intl.DateTimeFormat('es-ES', { weekday: 'long', timeZone: 'Europe/Lisbon' }).format(new Date(`${date}T12:00:00Z`))
  const label = `${day} ${formatLongDate(date)}`
  return date === todayInLisbon() ? `Hoy, ${label}` : label.charAt(0).toUpperCase() + label.slice(1)
}
