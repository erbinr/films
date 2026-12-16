import type { MovieDetails, UserStatus } from '@/lib/types'

// Sorteo: tres decisiones (para quién, ganas de, tiempo) y un interruptor para incluir lo de comprar.
// Siempre fuera: lo ya visto, lo oculto y el terror.

export type SorteoOptions = {
  forTwo: boolean
  genres: string[]
  /** Minutos como máximo; null = sin límite. */
  maxRuntime: number | null
  includeBuy: boolean
  /** Cuántas películas elige el sorteo con IA (1 a 4). El sorteo al azar elige siempre una. */
  count: number
  /** Solo Erbin y Vane: sortear con IA (true) o al azar de siempre (false). */
  ai: boolean
}


export const defaultSorteoOptions: SorteoOptions = { forTwo: true, genres: [], maxRuntime: 150, includeBuy: false, count: 1, ai: true }

export const MIN_COUNT = 1
export const MAX_COUNT = 4

/** Cantidad del sorteo con IA: entero de 1 a 4; cualquier otra cosa vuelve a 1. */
export function clampCount(value: unknown): number {
  const number = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(number)) return MIN_COUNT
  return Math.min(MAX_COUNT, Math.max(MIN_COUNT, Math.round(number)))
}

const HORROR = /terror|horror/

export function foldGenre(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLocaleLowerCase('es')
}

export function isHorrorMovie(movie: MovieDetails): boolean {
  return movie.genres.some((genre) => HORROR.test(foldGenre(genre)))
}

// Candidatas con las opciones elegidas. `statuses` ya viene unido para los dos si hace falta.
export function sorteoCandidates(movies: MovieDetails[], statuses: UserStatus[], options: SorteoOptions, country: string): MovieDetails[] {
  const byMovie = new Map(statuses.map((row) => [row.movie_id, row.status]))
  const genres = new Set(options.genres)
  return movies.filter((movie) => {
    if (isHorrorMovie(movie)) return false
    const status = byMovie.get(movie.id)
    if (status === 'watched' || status === 'not_interested') return false
    if (genres.size > 0 && !movie.genres.some((genre) => genres.has(genre))) return false
    if (options.maxRuntime != null && (movie.runtime == null || movie.runtime > options.maxRuntime)) return false
    const offers = movie.availability.filter((row) => row.country === country)
    if (offers.length === 0) return false
    if (!options.includeBuy && !offers.some((row) => row.type === 'subscription')) return false
    return true
  })
}

// Géneros para elegir: los que tienen candidatas sin filtrar por género, de más a menos (sin terror).
export function sorteoGenres(candidates: MovieDetails[], limit = 8): string[] {
  const counts = new Map<string, number>()
  for (const movie of candidates) for (const genre of movie.genres) counts.set(genre, (counts.get(genre) ?? 0) + 1)
  return [...counts.entries()]
    .filter(([genre]) => !HORROR.test(foldGenre(genre)))
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es'))
    .slice(0, limit)
    .map(([genre]) => genre)
}

// Elige una al azar, evitando repetir la anterior si hay más.
export function drawOne(candidates: MovieDetails[], previous: string | null = null, rand: () => number = Math.random): MovieDetails | null {
  const pool = candidates.length > 1 && previous ? candidates.filter((movie) => movie.id !== previous) : candidates
  if (pool.length === 0) return null
  return pool[Math.floor(rand() * pool.length)] ?? pool[0]
}

export function runtimeLabel(minutes: number | null): string {
  if (minutes == null) return 'Sin límite'
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return `Hasta ${hours} h${rest ? ` ${String(rest).padStart(2, '0')}` : ''}`
}

const KEY = 'films.sorteo'

export function readSorteoOptions(storage: Pick<Storage, 'getItem'> | null): SorteoOptions {
  try {
    const raw = storage?.getItem(KEY)
    if (!raw) return defaultSorteoOptions
    const value = JSON.parse(raw) as Partial<SorteoOptions>
    return {
      forTwo: typeof value.forTwo === 'boolean' ? value.forTwo : defaultSorteoOptions.forTwo,
      genres: Array.isArray(value.genres) ? value.genres.filter((genre): genre is string => typeof genre === 'string') : [],
      maxRuntime: value.maxRuntime === null || typeof value.maxRuntime === 'number' ? value.maxRuntime : defaultSorteoOptions.maxRuntime,
      includeBuy: value.includeBuy === true,
      count: value.count === undefined ? defaultSorteoOptions.count : clampCount(value.count),
      ai: typeof value.ai === 'boolean' ? value.ai : defaultSorteoOptions.ai,
    }
  } catch {
    return defaultSorteoOptions
  }
}

export function writeSorteoOptions(storage: Pick<Storage, 'setItem'> | null, options: SorteoOptions) {
  try {
    storage?.setItem(KEY, JSON.stringify(options))
  } catch {
    // sin almacenamiento: no se recuerda
  }
}

export function shuffle<T>(items: readonly T[], rand: () => number = Math.random): T[] {
  const next = [...items]
  for (let index = next.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(rand() * (index + 1))
    const current = next[index]
    const other = next[swap]
    if (current === undefined || other === undefined) continue
    next[index] = other
    next[swap] = current
  }
  return next
}

export function mergeHouseholdStatuses(mine: UserStatus[], partner: UserStatus[]): UserStatus[] {
  const byMovie = new Map<string, UserStatus>()
  for (const row of [...mine, ...partner]) {
    const current = byMovie.get(row.movie_id)
    if (!current) {
      byMovie.set(row.movie_id, row)
      continue
    }
    const rank = { not_interested: 3, watched: 2, watchlist: 1 }
    if ((rank[row.status] ?? 0) > (rank[current.status] ?? 0)) byMovie.set(row.movie_id, row)
  }
  return [...byMovie.values()]
}
