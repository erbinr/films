import { isHorrorMovie } from '@/lib/sorteo'
import { isAvailableInCountry } from '@/lib/prefs'
import type { MovieDetails } from '@/lib/types'

export function mixtapeFor(movie: MovieDetails, catalog: MovieDetails[], country: string, limit = 3): MovieDetails[] {
  const genres = new Set(movie.genres)
  const scored = catalog
    .filter((item) => item.id !== movie.id)
    .filter((item) => !isHorrorMovie(item))
    .filter((item) => isAvailableInCountry(item, country))
    .map((item) => {
      const overlap = item.genres.filter((genre) => genres.has(genre)).length
      const rating = item.imdb_rating ?? item.tmdb_vote_average ?? 0
      const yearGap = movie.year && item.year ? Math.abs(movie.year - item.year) : 20
      const score = overlap * 8 + rating - yearGap / 8
      return { item, overlap, score }
    })
    .filter((row) => row.overlap > 0)
    .sort((a, b) => b.score - a.score || a.item.id.localeCompare(b.item.id))
  return scored.slice(0, limit).map((row) => row.item)
}
