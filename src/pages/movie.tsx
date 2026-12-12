import { useState } from 'react'
import { toast } from 'sonner'
import { Link, useParams } from 'react-router-dom'
import { useCatalog } from '@/catalog/catalog-context'
import { GenreChips } from '@/components/genre-chips'
import { MovieActions } from '@/components/movie-actions'
import { MovieTitles, primaryTitle } from '@/components/movie-titles'
import { Poster } from '@/components/poster'
import { Ratings } from '@/components/ratings'
import { TrailerDialog } from '@/components/trailer-dialog'
import { PageState } from '@/components/page-state'
import { usePrefs } from '@/prefs/prefs-context'
import { youtubeId } from '@/lib/catalog'
import { nativeWatchUrl } from '@/lib/deep-links'
import { formatEuro, formatRuntime } from '@/lib/format'
import { mixtapeFor } from '@/lib/mixtape'
import { TYPE_LABEL, providerLabel } from '@/lib/providers'
import { MovieCard } from '@/components/movie-card'
import { MovieCast } from '@/components/movie-cast'
import { partnerStatusNote } from '@/lib/household'

export function MoviePage() {
  const { id } = useParams()
  const catalog = useCatalog()
  const { country, countryName, providerNames, household } = usePrefs()
  const [open, setOpen] = useState(false)
  if (catalog.loading && catalog.movies.length === 0) return <PageState title="Buscando la ficha…" />
  const movie = id ? catalog.movieFor(id) : undefined
  if (!movie) return <PageState title="Esa película no está en la sala." />
  const status = catalog.statusFor(movie.id)
  const video = youtubeId(movie.trailer_url)
  const offers = catalog.offersFor(movie)
  const mixtape = mixtapeFor(movie, catalog.browseMovies, country)
  const partnerNote = household ? partnerStatusNote(
        catalog.partnerStatuses.filter((row) => row.movie_id === movie.id),
        (userId) => household.members.find((member) => member.userId === userId)?.name ?? null,
      ) : null

  return (
    <div>
      <section className="relative h-[42vh] min-h-64 md:h-[52vh]">
        <Poster src={movie.backdrop_url ?? movie.poster_url} title={primaryTitle(movie)} size="hero" eager />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0c0b0a] via-[#0c0b0a]/40 to-transparent" />
      </section>
      <div className="relative z-10 -mt-28 grid w-full gap-6 px-3 md:-mt-36 md:grid-cols-[220px_1fr] md:px-10">
        <div className="hidden w-full overflow-hidden rounded-xl shadow-2xl md:block">
          <div className="aspect-[2/3]">
            <Poster src={movie.poster_url} title={primaryTitle(movie)} size="hero" />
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
          <div className="mt-6 flex flex-wrap items-center gap-2">
            <MovieActions movieId={movie.id} />
            <button
              type="button"
              className="inline-flex h-11 items-center px-2 text-sm text-[var(--gold)] underline-offset-4 hover:underline"
              onClick={() => void shareMovie(primaryTitle(movie), movie.id)}
            >
              Compartir
            </button>
          </div>
          {status?.status === 'watched' && status.rating != null && (
            <p className="mt-4 text-sm text-muted-foreground">
              Tu nota <span className="font-serif text-2xl text-[var(--accent)]">{status.rating}</span>
              <span>/10</span>
            </p>
          )}
          {partnerNote && <p className="mt-2 text-sm text-muted-foreground">{partnerNote}</p>}
          <MovieCast members={movie.main_cast ?? []} />
          <section className="mt-8">
            <h2 className="font-serif text-2xl">Dónde verla</h2>
            {offers.length === 0 ? (
              <p className="mt-3 text-muted-foreground">Todavía no hay oferta en {countryName}. El Worker la rellena desde TMDB.</p>
            ) : (
              <ul className="mt-3 divide-y divide-border rounded-xl border border-border">
                {offers.map((offer) => (
                  <li key={offer.id} className="flex items-center justify-between gap-3 px-4 py-3">
                    <div>
                      <p className="font-medium">{providerLabel(offer.provider, providerNames[offer.provider])}</p>
                      <p className="text-sm text-muted-foreground">
                        {TYPE_LABEL[offer.type] ?? offer.type}
                        {offer.price_eur != null ? ` · ${formatEuro(offer.price_eur)}` : ''}
                        {` · ${countryName}`}
                      </p>
                    </div>
                    <a href={nativeWatchUrl(offer, primaryTitle(movie))} target="_blank" rel="noreferrer noopener" className="text-sm text-[var(--gold)]">
                      Ver
                    </a>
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
          {mixtape.length > 0 && (
            <section className="mt-10">
              <h2 className="font-serif text-2xl">Si te gustó, prueba estas</h2>
              <div className="mt-4 grid grid-cols-1 gap-8 sm:grid-cols-3">
                {mixtape.map((item) => (
                  <MovieCard key={item.id} movie={item} />
                ))}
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

async function shareMovie(title: string, movieId: string) {
  const url = `${window.location.origin}/pelicula/${movieId}`
  if (navigator.share) {
    try {
      await navigator.share({ title, url })
    } catch {
      // cancelado por quien comparte
    }
    return
  }
  try {
    await navigator.clipboard.writeText(url)
    toast('Enlace copiado')
  } catch {
    toast.error('No se pudo copiar el enlace')
  }
}
