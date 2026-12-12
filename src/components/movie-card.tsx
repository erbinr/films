import { Link } from 'react-router-dom'
import { useCatalog } from '@/catalog/catalog-context'
import { MovieActions } from '@/components/movie-actions'
import { Poster } from '@/components/poster'
import { ProviderBadges } from '@/components/provider-badge'
import { MovieTitles, primaryTitle } from '@/components/movie-titles'
import { GenreChips } from '@/components/genre-chips'
import { Ratings } from '@/components/ratings'
import type { MovieDetails } from '@/lib/types'

export function MovieCard({ movie, reason }: { movie: MovieDetails; reason?: string }) {
  const status = useCatalog().statusFor(movie.id)
  return (
    <article className="flex flex-col gap-3">
      <Link to={`/pelicula/${movie.id}`} viewTransition className="block overflow-hidden rounded-xl bg-card shadow-[0_20px_50px_rgba(0,0,0,0.35)]">
        <div className="aspect-[2/3]">
          <Poster src={movie.poster_url} title={primaryTitle(movie)} />
        </div>
      </Link>
      <div className="space-y-2">
        <div>
          <MovieTitles
            movie={movie}
            variant="card"
            title={
              <Link to={`/pelicula/${movie.id}`} viewTransition className="hover:text-[var(--accent)]">
                {primaryTitle(movie)}
              </Link>
            }
          />
          <p className="mt-1 text-sm text-muted-foreground">
            {[movie.year, movie.director].filter(Boolean).join(' · ')}
          </p>
        </div>
        <GenreChips genres={movie.genres} />
        {reason && <p className="text-sm text-balance text-[var(--cream)]/90">{reason}</p>}
        <Ratings movie={movie} />
        {status?.status === 'watched' && status.rating != null && (
          <p className="text-sm text-muted-foreground">
            Tu nota <span className="font-serif text-lg text-[var(--accent)]">{status.rating}</span>/10
          </p>
        )}
        <ProviderBadges availability={movie.availability} movie={movie} summary />
        <MovieActions movieId={movie.id} compact />
      </div>
    </article>
  )
}
