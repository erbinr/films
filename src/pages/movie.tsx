import { useState } from 'react'
import { toast } from 'sonner'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { Share2Icon, XIcon } from 'lucide-react'
import { useCatalog } from '@/catalog/catalog-context'
import { FactsLine, ScoresLine, WatchTag } from '@/components/data-line'
import { GenreChips } from '@/components/genre-chips'
import { TrailerCta } from '@/components/hoy-feature'
import { MovieActions } from '@/components/movie-actions'
import { MovieCard } from '@/components/movie-card'
import { MovieCast } from '@/components/movie-cast'
import { CinemaNote } from '@/components/cinema-note'
import { CinemaWatched } from '@/components/cinema-watched'
import { CINEMA_NAME } from '@/lib/cinema'
import { wasInCinema } from '@/lib/catalog'
import { MovieTitles, primaryTitle } from '@/components/movie-titles'
import { PageState } from '@/components/page-state'
import { Poster } from '@/components/poster'
import { PosterZoom } from '@/components/poster-zoom'
import { Synopsis } from '@/components/synopsis'
import { usePrefs } from '@/prefs/prefs-context'
import { nativeWatchUrl } from '@/lib/deep-links'
import { formatEuro, formatRating } from '@/lib/format'
import { partnerStatusNote } from '@/lib/household'
import { mixtapeFor } from '@/lib/mixtape'
import { TYPE_ACTION, TYPE_LABEL, orderOffers, providerLabel } from '@/lib/providers'
import type { Availability } from '@/lib/types'
import { cn } from 'cn'

// Ficha, en el orden en que se decide: portada y datos, tráiler, dónde verla, sinopsis y reparto.
export function MoviePage() {
  const { id } = useParams()
  const catalog = useCatalog()
  const { country, countryName, household } = usePrefs()
  const navigate = useNavigate()
  const location = useLocation()
  // Si se llegó desde dentro de la app, cerrar vuelve atrás (y conserva el scroll); si se abrió desde un enlace, va al catálogo.
  const close = () => (location.key !== 'default' ? navigate(-1) : navigate('/catalogo', { replace: true }))
  if (catalog.loading && catalog.movies.length === 0) return <PageState title="Buscando la ficha…" />
  const movie = id ? catalog.movieFor(id) : undefined
  if (!movie) return <PageState title="Esa película no está en Films." />
  const title = primaryTitle(movie)
  const status = catalog.statusFor(movie.id)
  const offers = orderOffers(catalog.offersFor(movie))
  const mixtape = mixtapeFor(movie, catalog.browseMovies, country)
  const partnerNote = household
    ? partnerStatusNote(
        catalog.partnerStatuses.filter((row) => row.movie_id === movie.id),
        (userId) => household.members.find((member) => member.userId === userId)?.name ?? null,
      )
    : null

  return (
    <div className="pb-10">
      <button
        type="button"
        aria-label="Cerrar la ficha"
        onClick={() => void close()}
        className="fixed top-[calc(env(safe-area-inset-top)+0.75rem)] right-3 z-30 grid size-11 place-items-center rounded-full bg-black/55 text-[var(--cream)] shadow-[0_4px_14px_rgba(0,0,0,0.35)] backdrop-blur-md hover:bg-black/70 md:top-5 md:right-6"
      >
        <XIcon className="size-5" strokeWidth={2} />
      </button>
      <section className="relative h-[30vh] min-h-48 md:h-[44vh]" aria-hidden="true">
        <Poster src={movie.backdrop_url ?? movie.poster_url} title="" size="hero" eager />
        <div className="absolute inset-0 bg-gradient-to-t from-[var(--sala)] via-[var(--sala)]/50 to-transparent" />
      </section>
      <div className="relative z-10 -mt-24 w-full max-w-4xl px-3 md:-mt-36 md:px-10">
        <div className="grid grid-cols-[minmax(0,8.5rem)_minmax(0,1fr)] items-end gap-3.5 md:grid-cols-[13rem_minmax(0,1fr)] md:gap-6">
          <PosterZoom src={movie.poster_url} title={title} />
          <div className="flex min-w-0 flex-col gap-1.5 pb-0.5">
            <MovieTitles movie={movie} variant="ficha" />
            <FactsLine movie={movie} />
            <ScoresLine movie={movie} />
            <div className="mt-0.5">
              <WatchTag movie={movie} withProvider />
            </div>
          </div>
        </div>
        {(movie.director || movie.genres.length > 0) && (
          <div className="mt-4 flex flex-col gap-2">
            {movie.director && (
              <p className="text-sm text-muted-foreground">
                Dirección <span className="text-[var(--cream)]">{movie.director}</span>
              </p>
            )}
            <GenreChips genres={movie.genres} dense />
          </div>
        )}
        <TrailerCta url={movie.trailer_url} title={title} href={null} />
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <MovieActions movieId={movie.id} />
          {/* Estuvo (o está) en cartelera: se puede apuntar como ida al cine para el wrapped. */}
          {movie.tmdb_id != null && wasInCinema(movie) && (
            <CinemaWatched tmdbId={movie.tmdb_id} titles={movie} cinemaName={CINEMA_NAME} />
          )}
          <button
            type="button"
            aria-label="Compartir"
            className="grid size-11 place-items-center rounded-xl text-muted-foreground hover:bg-white/5 hover:text-foreground"
            onClick={() => void shareMovie(title, movie.id)}
          >
            <Share2Icon className="size-5" strokeWidth={1.75} />
          </button>
        </div>
        {(status?.status === 'watched' && status.rating != null) || partnerNote ? (
          <div className="mt-4 rounded-xl bg-[var(--butaca)] px-4 py-3 text-sm">
            {status?.status === 'watched' && status.rating != null && (
              <p className="flex items-baseline gap-2">
                <span className="text-muted-foreground">Tu nota</span>
                <span className="font-serif text-2xl font-semibold text-[var(--accent)]">{formatRating(status.rating)}</span>
              </p>
            )}
            {partnerNote && <p className="text-muted-foreground">{partnerNote}</p>}
          </div>
        ) : null}
        <Offers offers={offers} countryName={countryName} title={title} />
        <CinemaNote movie={movie} />
        {movie.overview && (
          <section className="mt-8">
            <h2 className="sr-only">Sinopsis</h2>
            <Synopsis text={movie.overview} />
          </section>
        )}
        <MovieCast members={movie.main_cast ?? []} />
        {mixtape.length > 0 && (
          <section className="mt-10">
            <h2 className="font-serif text-2xl">Si te gustó, prueben estas</h2>
            <div className="mt-4 grid grid-cols-3 gap-x-2.5 gap-y-6 sm:grid-cols-4">
              {mixtape.map((item) => (
                <MovieCard key={item.id} movie={item} />
              ))}
            </div>
          </section>
        )}
        <p className="mt-8 flex flex-wrap gap-x-5 gap-y-2 text-sm">
          {movie.imdb_id && (
            <a className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline" href={`https://www.imdb.com/title/${movie.imdb_id}`} target="_blank" rel="noreferrer noopener">
              Ficha en IMDb
            </a>
          )}
          <Link to="/catalogo" className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
            Volver al catálogo
          </Link>
        </p>
      </div>
    </div>
  )
}

const VISIBLE_OFFERS = 3

// Dónde verla: primero lo incluido en una suscripción («Ver»), luego alquiler y compra con precio. Más de tres se pliegan.
function Offers({ offers, countryName, title }: { offers: Availability[]; countryName: string; title: string }) {
  const { providerNames } = usePrefs()
  const [all, setAll] = useState(false)
  const shown = all ? offers : offers.slice(0, VISIBLE_OFFERS)
  return (
    <section className="mt-8">
      <h2 className="font-serif text-2xl">Dónde verla</h2>
      {offers.length === 0 ? (
        <p className="mt-3 text-muted-foreground">Todavía no está en ninguna plataforma de {countryName}.</p>
      ) : (
        <ul className="mt-3 overflow-hidden rounded-xl bg-[var(--butaca)]">
          {shown.map((offer) => {
            const ver = offer.type === 'subscription'
            return (
              <li key={offer.id} className="border-b border-[var(--sala)]/70 last:border-b-0">
                <a
                  href={nativeWatchUrl(offer, title)}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="flex min-h-14 items-center justify-between gap-3 px-4 py-2.5 hover:bg-white/[0.03]"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-[var(--cream)]">{providerLabel(offer.provider, providerNames[offer.provider])}</span>
                    <span className="block text-xs text-muted-foreground">
                      {TYPE_LABEL[offer.type] ?? offer.type}
                      {offer.price_eur != null ? `, ${formatEuro(offer.price_eur)}` : ''}
                    </span>
                  </span>
                  <span
                    className={cn(
                      'inline-flex h-6 shrink-0 items-center rounded-md px-2 text-xs font-semibold',
                      ver ? 'bg-[var(--accent)] text-[var(--primary-foreground)]' : 'border border-[var(--acomodador)] text-[var(--cream)]',
                    )}
                  >
                    {TYPE_ACTION[offer.type] ?? 'Ver'}
                  </span>
                </a>
              </li>
            )
          })}
          {offers.length > VISIBLE_OFFERS && (
            <li>
              <button type="button" aria-expanded={all} onClick={() => setAll((value) => !value)} className="h-11 w-full text-sm text-muted-foreground hover:text-foreground">
                {all ? 'Mostrar menos' : offers.length - VISIBLE_OFFERS === 1 ? '1 opción más' : `${offers.length - VISIBLE_OFFERS} opciones más`}
              </button>
            </li>
          )}
        </ul>
      )}
    </section>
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
