import type { MovieDetails, UserStatus } from '@/lib/types'

export function bothWatchlists(movies: MovieDetails[], mine: UserStatus[], partner: UserStatus[]): MovieDetails[] {
  const theirs = new Set(partner.filter((row) => row.status === 'watchlist').map((row) => row.movie_id))
  const mineIds = new Set(mine.filter((row) => row.status === 'watchlist').map((row) => row.movie_id))
  return movies.filter((movie) => mineIds.has(movie.id) && theirs.has(movie.id))
}

export function bothLoved(movies: MovieDetails[], mine: UserStatus[], partner: UserStatus[], minRating = 8): MovieDetails[] {
  const score = (rows: UserStatus[]) =>
    new Map(rows.filter((row) => row.status === 'watched' && row.rating != null && row.rating >= minRating).map((row) => [row.movie_id, row.rating as number]))
  const mineLoved = score(mine)
  const theirs = score(partner)
  return movies.filter((movie) => mineLoved.has(movie.id) && theirs.has(movie.id))
}
