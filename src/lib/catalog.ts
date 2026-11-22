import { displayTitles } from '@/lib/titles'
import type { CatalogFilters, MovieDetails, Shelf, Suggestion } from '@/lib/types'

export function pickSuggestionDate(dates: string[], today: string): string | null {
  const unique = [...new Set(dates)].sort()
  if (unique.length === 0) return null
  const upToToday = unique.filter((date) => date <= today)
  return upToToday.at(-1) ?? unique.at(-1) ?? null
}

export function suggestionsForDate(suggestions: Suggestion[], date: string | null): Suggestion[] {
  if (!date) return []
  return suggestions.filter((item) => item.date === date).sort((a, b) => a.position - b.position)
}

export function moviesOnShelf(
  movies: MovieDetails[],
  statuses: { movie_id: string; status: string }[],
  shelf: Shelf,
): MovieDetails[] {
  const byMovie = new Map(statuses.map((row) => [row.movie_id, row.status]))
  return movies.filter((movie) => {
    const status = byMovie.get(movie.id)
    if (shelf === 'vistas') return status === 'watched'
    if (shelf === 'ocultas') return status === 'not_interested'
    return status !== 'watched' && status !== 'not_interested'
  })
}

export function filterMovies(movies: MovieDetails[], filters: CatalogFilters): MovieDetails[] {
  const query = filters.q.trim().toLocaleLowerCase('es')
  const matched = movies.filter((movie) => {
    if (query) {
      const haystack = [movie.title, movie.original_title, movie.title_es, movie.title_pt, movie.title_en, movie.director]
        .filter(Boolean)
        .join(' ')
        .toLocaleLowerCase('es')
      if (!haystack.includes(query)) return false
    }
    if (filters.genre && !movie.genres.includes(filters.genre)) return false
    if (filters.provider && !movie.availability.some((row) => row.provider === filters.provider)) return false
    if (filters.type && !movie.availability.some((row) => row.type === filters.type)) return false
    if (filters.minImdb != null && (movie.imdb_rating == null || movie.imdb_rating < filters.minImdb)) return false
    if (filters.minRt != null && (movie.rt_score == null || movie.rt_score < filters.minRt)) return false
    return true
  })
  return matched.sort((a, b) => compareMovies(a, b, filters.sort))
}

function compareMovies(a: MovieDetails, b: MovieDetails, sort: CatalogFilters['sort']): number {
  if (sort === 'title') return displayTitles(a).primary.localeCompare(displayTitles(b).primary, 'es')
  if (sort === 'year') return (b.year ?? -1) - (a.year ?? -1)
  if (sort === 'runtime') return (b.runtime ?? -1) - (a.runtime ?? -1)
  if (sort === 'rt') return (b.rt_score ?? -1) - (a.rt_score ?? -1)
  return (b.imdb_rating ?? -1) - (a.imdb_rating ?? -1)
}

export function youtubeId(url: string | null): string | null {
  if (!url) return null
  try {
    const parsed = new URL(url)
    if (parsed.hostname === 'youtu.be') return parsed.pathname.slice(1) || null
    if (parsed.hostname.endsWith('youtube.com') || parsed.hostname.endsWith('youtube-nocookie.com')) {
      if (parsed.pathname.startsWith('/embed/')) return parsed.pathname.split('/')[2] || null
      return parsed.searchParams.get('v')
    }
  } catch {
    return null
  }
  return null
}

export function linkLabel(url: string): string {
  try {
    const host = new URL(url).hostname
    if (host.includes('justwatch')) return 'JustWatch'
    if (host.includes('netflix')) return 'Netflix'
    if (host.includes('apple.com')) return 'Apple TV'
    if (host.includes('primevideo') || host.includes('amazon')) return 'Prime Video'
  } catch {
    return 'Abrir'
  }
  return 'Abrir'
}
