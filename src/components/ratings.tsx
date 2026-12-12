import { formatScore, visibleRatings } from '@/lib/format'
import type { Movie } from '@/lib/types'

// Lenguaje Sala: etiqueta en gris y cifra en crema, sin colores de marca.
export function Ratings({ movie, className }: { movie: Pick<Movie, 'imdb_rating' | 'rt_score' | 'tmdb_vote_average'>; className?: string }) {
  const ratings = visibleRatings(movie)
  if (ratings.imdb == null && ratings.rt == null && ratings.tmdb == null) return null
  const items = [
    ratings.imdb != null ? ['IMDb', formatScore(ratings.imdb)] : null,
    ratings.rt != null ? ['RT', String(ratings.rt)] : null,
    ratings.tmdb != null ? ['TMDB', formatScore(ratings.tmdb)] : null,
  ].filter((item): item is string[] => item != null)
  return (
    <p className={className ?? 'flex flex-wrap gap-x-3 gap-y-1 text-sm tabular-nums'}>
      {items.map(([label, value]) => (
        <span key={label}>
          <span className="text-muted-foreground">{label}</span> <span className="font-semibold text-[var(--cream)]">{value}</span>
        </span>
      ))}
    </p>
  )
}
