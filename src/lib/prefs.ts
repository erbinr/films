import { isHorrorMovie } from '@/lib/sorteo'
import type { MovieDetails } from '@/lib/types'

export type HousePrefs = {
  hideHorror: boolean
  minImdb: number | null
  minRt: number | null
}

export const DEFAULT_PREFS: HousePrefs = {
  hideHorror: true,
  minImdb: null,
  minRt: null,
}

export function passesHousePrefs(movie: MovieDetails, prefs: HousePrefs): boolean {
  if (prefs.hideHorror && isHorrorMovie(movie)) return false
  if (prefs.minImdb != null) {
    const score = movie.imdb_rating ?? movie.tmdb_vote_average
    if (score == null || score < prefs.minImdb) return false
  }
  if (prefs.minRt != null && (movie.rt_score == null || movie.rt_score < prefs.minRt)) return false
  return true
}

export function availabilityInCountry(movie: MovieDetails, country: string) {
  return movie.availability.filter((row) => row.country === country)
}

export function isAvailableInCountry(movie: MovieDetails, country: string): boolean {
  return availabilityInCountry(movie, country).length > 0
}
