import { formatScore, visibleRatings } from '@/lib/format'
import type { Movie } from '@/lib/types'

export function Ratings({ movie, className }: { movie: Pick<Movie, 'imdb_rating' | 'rt_score' | 'tmdb_vote_average'>; className?: string }) {
  const ratings = visibleRatings(movie)
  if (ratings.imdb == null && ratings.rt == null && ratings.tmdb == null) return null
  return (
    <p className={className ?? 'flex flex-wrap gap-x-3 gap-y-1 text-sm text-[var(--cream)]'}>
      {ratings.imdb != null && (
        <span>
          <span className="text-[var(--gold)]">IMDb</span> {formatScore(ratings.imdb)}
        </span>
      )}
      {ratings.rt != null && (
        <span>
          <span className="text-[#f07167]">RT</span> {ratings.rt}
        </span>
      )}
      {ratings.tmdb != null && (
        <span>
          <span className="text-muted-foreground">TMDB</span> {formatScore(ratings.tmdb)}
        </span>
      )}
    </p>
  )
}
