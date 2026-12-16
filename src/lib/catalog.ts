import { fold } from '@/lib/cast'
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

/**
 * Lista principal del catálogo: lo que se puede ver en casa en el país elegido y lo que está ahora en la
 * cartelera de NOS. Las fichas ocultas (salieron de cartelera sin plataforma) no salen aquí.
 */
export function isOnCatalogShelf(movie: MovieDetails, availableHere: boolean): boolean {
  if (!movie.catalog_visible) return false
  return availableHere || movie.in_cinema
}

/**
 * Las ocultas entran al buscar por nombre (para abrir su ficha y marcarlas como vistas) y con el filtro
 * «Pasaron por el cine».
 */
export function catalogPool(shelfMovies: MovieDetails[], allMovies: MovieDetails[], includeHidden: boolean): MovieDetails[] {
  if (!includeHidden) return shelfMovies
  const hidden = allMovies.filter((movie) => !movie.catalog_visible)
  if (hidden.length === 0) return shelfMovies
  const seen = new Set(shelfMovies.map((movie) => movie.id))
  return [...shelfMovies, ...hidden.filter((movie) => !seen.has(movie.id))]
}

export function wantsHidden(filters: Pick<CatalogFilters, 'q' | 'cinema'>): boolean {
  return filters.q.trim() !== '' || filters.cinema === 'all'
}

/** Pasó (o está) en la cartelera de NOS: entró por ella o estuvo en cines alguna vez. */
export function wasInCinema(movie: MovieDetails): boolean {
  return (
    movie.in_cinema ||
    movie.catalog_source === 'cinema' ||
    movie.cinema_first_seen_at != null ||
    movie.cinema_left_at != null
  )
}

/** Marca en el snapshot local que la ficha pasó por el cine (si no lo estaba ya), para que el filtro cambie sin recargar. */
export function withCinemaSeen(movies: MovieDetails[], movieId: string, seenAt: string): MovieDetails[] {
  return movies.map((movie) =>
    movie.id === movieId && movie.cinema_first_seen_at == null ? { ...movie, cinema_first_seen_at: seenAt } : movie,
  )
}

export function filterMovies(movies: MovieDetails[], filters: CatalogFilters): MovieDetails[] {
  const query = fold(filters.q.trim())
  const matched = movies.filter((movie) => {
    if (query) {
      const haystack = [
        movie.title,
        movie.original_title,
        movie.title_es,
        movie.title_pt,
        movie.title_en,
        movie.director,
        ...(movie.main_cast ?? []).map((member) => member.name),
      ]
        .filter(Boolean)
        .join(' ')
      if (!fold(haystack).includes(query)) return false
    }
    if (filters.cinema === 'now' && !movie.in_cinema) return false
    if (filters.cinema === 'all' && !wasInCinema(movie)) return false
    if (filters.genre && !movie.genres.includes(filters.genre)) return false
    if (filters.provider && !movie.availability.some((row) => row.provider === filters.provider)) return false
    if (filters.type && !movie.availability.some((row) => row.type === filters.type)) return false
    if (filters.minImdb != null && (movie.imdb_rating == null || movie.imdb_rating < filters.minImdb)) return false
    if (filters.minRt != null && (movie.rt_score == null || movie.rt_score < filters.minRt)) return false
    if (filters.maxRuntime != null && (movie.runtime == null || movie.runtime > filters.maxRuntime)) return false
    return true
  })
  return matched.sort((a, b) => compareMovies(a, b, filters.sort))
}

const TITLE_LOCALES = ['es', 'pt'] as const

export function compareTitles(a: MovieDetails, b: MovieDetails): number {
  const byName = displayTitles(a).primary.localeCompare(displayTitles(b).primary, TITLE_LOCALES, { sensitivity: 'base' })
  if (byName !== 0) return byName
  return a.id.localeCompare(b.id)
}

function addedTime(movie: MovieDetails): number {
  if (!movie.created_at) return 0
  const time = Date.parse(movie.created_at)
  return Number.isFinite(time) ? time : 0
}

function compareMovies(a: MovieDetails, b: MovieDetails, sort: CatalogFilters['sort']): number {
  if (sort === 'title') return compareTitles(a, b)
  if (sort === 'added') {
    const byDate = addedTime(b) - addedTime(a)
    if (byDate !== 0) return byDate
    return compareTitles(a, b)
  }
  if (sort === 'year') return (b.year ?? -1) - (a.year ?? -1)
  if (sort === 'runtime') return (b.runtime ?? -1) - (a.runtime ?? -1)
  if (sort === 'rt') return (b.rt_score ?? -1) - (a.rt_score ?? -1)
  return (b.imdb_rating ?? -1) - (a.imdb_rating ?? -1)
}

export const SORT_KEYS: CatalogFilters['sort'][] = ['added', 'title', 'imdb', 'rt', 'year', 'runtime']

export function isSortKey(value: string | null): value is CatalogFilters['sort'] {
  return value != null && (SORT_KEYS as string[]).includes(value)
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
