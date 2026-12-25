import { formatRuntimeShort, formatScore, visibleRatings } from '@/lib/format'
import { orderOffers, providerLabel, watchMode } from '@/lib/providers'
import { usePrefs } from '@/prefs/prefs-context'
import type { MovieDetails } from '@/lib/types'
import { cn } from 'cn'

type DataMovie = Pick<MovieDetails, 'year' | 'runtime' | 'imdb_rating' | 'rt_score' | 'tmdb_vote_average' | 'availability'> & {
  country_code?: string | null
  metascore?: number | null
}

// Línea de datos del lenguaje Sala: «año · duración · país». Igual en Hoy, Catálogo, Listas y la ficha.
export function FactsLine({ movie, className }: { movie: DataMovie; className?: string }) {
  const facts = [movie.year, formatRuntimeShort(movie.runtime), movie.country_code?.toUpperCase()].filter(Boolean)
  if (facts.length === 0) return null
  return <p className={cn('truncate text-xs text-muted-foreground tabular-nums', className)}>{facts.join(' · ')}</p>
}

// Notas: IMDb y RT; si no hay ninguna, Metacritic; si tampoco, TMDB. Etiqueta en gris, cifra en crema.
export function ScoresLine({ movie, className, short = false }: { movie: DataMovie; className?: string; short?: boolean }) {
  const ratings = visibleRatings(movie)
  const items = [
    ratings.imdb != null ? ['IMDb', formatScore(ratings.imdb)] : null,
    ratings.rt != null && !(short && ratings.imdb != null) ? ['RT', String(ratings.rt)] : null,
    ratings.metascore != null ? ['MC', String(ratings.metascore)] : null,
    ratings.tmdb != null ? ['TMDB', formatScore(ratings.tmdb)] : null,
  ].filter((item): item is string[] => item != null)
  if (items.length === 0) return null
  return (
    <p className={cn('flex gap-2.5 text-xs whitespace-nowrap tabular-nums', className)}>
      {items.map(([label, value]) => (
        <span key={label}>
          <span className="text-muted-foreground">{label}</span> <span className="font-semibold text-[var(--cream)]">{value}</span>
        </span>
      ))}
    </p>
  )
}

// «Ver» si está en alguna suscripción del país; «Alquilar» o «Comprar» si se paga aparte.
export function WatchTag({
  movie,
  withProvider = false,
}: {
  movie: Pick<MovieDetails, 'availability'> & Partial<Pick<MovieDetails, 'in_cinema'>>
  withProvider?: boolean
}) {
  const { country, providerNames } = usePrefs()
  const rows = orderOffers(movie.availability.filter((row) => row.country === country))
  const mode = watchMode(rows)
  if (!mode) {
    // En la lista principal también salen las de cartelera, que aún no tienen plataforma.
    if (!movie.in_cinema) return null
    return (
      <span className="inline-flex h-5 items-center rounded-md border border-[var(--gold)]/60 px-1.5 text-[11px] font-semibold text-[var(--gold)]">
        En cines
      </span>
    )
  }
  const best = rows[0]
  const name = withProvider && best ? providerLabel(best.provider, providerNames[best.provider]) : null
  return (
    <span
      className={cn(
        'inline-flex h-5 items-center gap-1 rounded-md px-1.5 text-[11px] font-semibold',
        mode === 'ver' ? 'bg-[var(--accent)] text-[var(--primary-foreground)]' : 'border border-[var(--acomodador)] text-[var(--cream)]',
      )}
    >
      {{ ver: 'Ver', alquilar: 'Alquilar', comprar: 'Comprar' }[mode]}
      {name && <span className="font-normal opacity-80">{name}</span>}
    </span>
  )
}
