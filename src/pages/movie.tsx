import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useCatalog } from '@/catalog/catalog-context'
import { GenreChips } from '@/components/genre-chips'
import { MovieActions } from '@/components/movie-actions'
import { MovieTitles, primaryTitle } from '@/components/movie-titles'
import { Poster } from '@/components/poster'
import { Ratings } from '@/components/ratings'
import { TrailerDialog } from '@/components/trailer-dialog'
import { PageState } from '@/pages/home'
import { linkLabel, youtubeId } from '@/lib/catalog'
import { formatEuro, formatRuntime } from '@/lib/format'
import { TYPE_LABEL, providerLabel } from '@/lib/providers'

export function MoviePage() {
  const { id } = useParams()
  const catalog = useCatalog()
  const [open, setOpen] = useState(false)
  if (catalog.loading && catalog.movies.length === 0) return <PageState title="Buscando la ficha…" />
  const movie = catalog.movies.find((item) => item.id === id)
  if (!movie) return <PageState title="Esa película no está en la sala." />
  const status = catalog.statusFor(movie.id)
  const video = youtubeId(movie.trailer_url)
  const local = movie.availability.filter((row) => row.country === 'PT')
  const offers = local.length > 0 ? local : movie.availability

  return (
    <div>
      <section className="relative h-[42vh] min-h-64 md:h-[52vh]">
        <Poster src={movie.backdrop_url ?? movie.poster_url} title={primaryTitle(movie)} />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0c0b0a] via-[#0c0b0a]/40 to-transparent" />
      </section>
      <div className="relative z-10 -mt-28 grid w-full gap-6 px-3 md:-mt-36 md:grid-cols-[220px_1fr] md:px-10">
        <div className="hidden w-full overflow-hidden rounded-xl shadow-2xl md:block">
          <div className="aspect-[2/3]">
            <Poster src={movie.poster_url} title={primaryTitle(movie)} />
          </div>
        </div>
        <div className="max-w-3xl">
          <p className="text-xs tracking-[0.2em] text-[var(--gold)] uppercase">{movie.year ?? 'Sin año'}</p>
          <div className="mt-2">
            <MovieTitles movie={movie} variant="page" />
          </div>
          <p className="mt-3 text-sm text-muted-foreground">
            {[formatRuntime(movie.runtime), movie.director].filter(Boolean).join(' · ')}
          </p>
          <div className="mt-3">
            <GenreChips genres={movie.genres} />
          </div>
          <div className="mt-4">
            <Ratings movie={movie} />
          </div>
          {movie.overview && <p className="mt-5 max-w-2xl text-lg text-balance text-[var(--cream)]/90">{movie.overview}</p>}
          <div className="mt-6">
            <MovieActions movieId={movie.id} />
          </div>
          {status?.status === 'watched' && status.rating != null && (
            <p className="mt-4 text-sm text-muted-foreground">
              Tu nota <span className="font-serif text-2xl text-[var(--accent)]">{status.rating}</span>
              <span>/10</span>
            </p>
          )}
          <section className="mt-8">
            <h2 className="font-serif text-2xl">Dónde verla</h2>
            {offers.length === 0 ? (
              <p className="mt-3 text-muted-foreground">Todavía no hay oferta en Portugal. El Worker la rellena desde TMDB.</p>
            ) : (
              <ul className="mt-3 divide-y divide-border rounded-xl border border-border">
                {offers.map((offer) => (
                  <li key={offer.id} className="flex items-center justify-between gap-3 px-4 py-3">
                    <div>
                      <p className="font-medium">{providerLabel(offer.provider)}</p>
                      <p className="text-sm text-muted-foreground">
                        {TYPE_LABEL[offer.type] ?? offer.type}
                        {offer.price_eur != null ? ` · ${formatEuro(offer.price_eur)}` : ''}
                        {offer.country !== 'PT' ? ` · ${offer.country}` : ' · Portugal'}
                      </p>
                    </div>
                    {offer.url && (
                      <a href={offer.url} target="_blank" rel="noreferrer noopener" className="text-sm text-[var(--gold)]">
                        {linkLabel(offer.url)}
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
          {video && (
            <section className="mt-8">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="font-serif text-2xl">Tráiler</h2>
                <button type="button" className="text-sm text-[var(--gold)]" onClick={() => setOpen(true)}>
                  Ampliar
                </button>
              </div>
              <div className="aspect-video overflow-hidden rounded-xl bg-black">
                <iframe
                  className="h-full w-full"
                  src={`https://www.youtube-nocookie.com/embed/${video}?rel=0`}
                  title={`Tráiler de ${primaryTitle(movie)}`}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              </div>
            </section>
          )}
          {movie.imdb_id && (
            <p className="mt-6 text-sm">
              <a className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline" href={`https://www.imdb.com/title/${movie.imdb_id}`} target="_blank" rel="noreferrer noopener">
                Ficha en IMDb
              </a>
            </p>
          )}
          <p className="mt-8">
            <Link to="/catalogo" className="text-sm text-muted-foreground">
              Volver al catálogo
            </Link>
          </p>
        </div>
      </div>
      <TrailerDialog url={movie.trailer_url} title={primaryTitle(movie)} open={open} onOpenChange={setOpen} />
    </div>
  )
}
