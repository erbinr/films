import type { MovieDetails, UserStatus, WatchStatus } from '@/lib/types'

export type SorteoCount = 1 | 2 | 3 | 4
export type SorteoMood = 'scifi' | 'drama' | 'comedy' | 'action'
export type SorteoDuration = 'any' | 'under2h' | 'under2h30'
export type SorteoWhere = 'any' | 'netflix' | 'prime' | 'appletv_plus' | 'appletv_store'

export type SorteoAnswers = {
  count: SorteoCount
  moods: SorteoMood[]
  duration: SorteoDuration
  where: SorteoWhere
  excludeWatched: boolean
  forTwo: boolean
}

export type SorteoRelaxation = 'duration' | 'mood' | 'where' | 'watched'

export type SorteoResult = {
  picks: MovieDetails[]
  relaxed: SorteoRelaxation[]
  notes: string[]
}

const HORROR = /terror|horror/
const MOOD_MATCH: Record<Exclude<SorteoMood, 'any'>, RegExp> = {
  scifi: /ciencia ficcion|aventura|sci-?fi|science fiction/,
  drama: /drama/,
  comedy: /comedia|comedy/,
  action: /accion|action/,
}

export const SORTEO_RELAX_NOTES: Record<SorteoRelaxation, string> = {
  duration: 'He quitado el límite de duración para encontrar opciones.',
  mood: 'He abierto el género para encontrar opciones.',
  where: 'He buscado en todos los catálogos para encontrar opciones.',
  watched: 'He incluido películas que ya has visto para completar el sorteo.',
}

export const defaultSorteoAnswers: SorteoAnswers = {
  count: 1,
  moods: [],
  duration: 'any',
  where: 'any',
  excludeWatched: true,
  forTwo: false,
}

export function foldGenre(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLocaleLowerCase('es')
}

export function isHorrorMovie(movie: MovieDetails): boolean {
  return movie.genres.some((genre) => HORROR.test(foldGenre(genre)))
}

function statusOf(movie: MovieDetails, statuses: UserStatus[]): WatchStatus | undefined {
  return statuses.find((row) => row.movie_id === movie.id)?.status
}

function matchesMood(movie: MovieDetails, moods: readonly SorteoMood[]): boolean {
  if (moods.length === 0) return true
  return moods.some((mood) => {
    const pattern = MOOD_MATCH[mood]
    return movie.genres.some((genre) => pattern.test(foldGenre(genre)))
  })
}

function matchesDuration(movie: MovieDetails, duration: SorteoDuration): boolean {
  if (duration === 'any') return true
  if (movie.runtime == null) return false
  if (duration === 'under2h') return movie.runtime < 120
  return movie.runtime < 150
}

function matchesWhere(movie: MovieDetails, where: SorteoWhere): boolean {
  if (where === 'any') return true
  return movie.availability.some((row) => {
    if (where === 'appletv_store') return row.provider === 'appletv_store' && (row.type === 'rent' || row.type === 'buy')
    return row.provider === where
  })
}

export function sorteoPool(
  movies: MovieDetails[],
  statuses: UserStatus[],
  answers: SorteoAnswers,
  relaxed: readonly SorteoRelaxation[] = [],
): MovieDetails[] {
  const skip = new Set(relaxed)
  return movies.filter((movie) => {
    if (isHorrorMovie(movie)) return false
    const status = statusOf(movie, statuses)
    if (status === 'not_interested') return false
    if (answers.excludeWatched && !skip.has('watched') && status === 'watched') return false
    if (!skip.has('mood') && !matchesMood(movie, answers.moods)) return false
    if (!skip.has('duration') && !matchesDuration(movie, answers.duration)) return false
    if (!skip.has('where') && !matchesWhere(movie, answers.where)) return false
    return true
  })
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

const RELAX_ORDER: SorteoRelaxation[] = ['duration', 'mood', 'where', 'watched']

export function pickSorteo(
  movies: MovieDetails[],
  statuses: UserStatus[],
  answers: SorteoAnswers,
  rand: () => number = Math.random,
): SorteoResult {
  const relaxed: SorteoRelaxation[] = []
  let pool = sorteoPool(movies, statuses, answers, relaxed)

  for (const step of RELAX_ORDER) {
    if (pool.length >= answers.count) break
    if (step === 'duration' && answers.duration === 'any') continue
    if (step === 'mood' && answers.moods.length === 0) continue
    if (step === 'where' && answers.where === 'any') continue
    if (step === 'watched' && !answers.excludeWatched) continue
    relaxed.push(step)
    pool = sorteoPool(movies, statuses, answers, relaxed)
  }

  const picks = shuffle(pool, rand).slice(0, Math.min(answers.count, pool.length))
  const notes = relaxed.map((step) => SORTEO_RELAX_NOTES[step])
  if (picks.length === 0) {
    notes.push('No he encontrado ninguna película que encaje, ni relajando los filtros.')
  } else if (picks.length < answers.count) {
    notes.push(`Solo he encontrado ${picks.length} ${picks.length === 1 ? 'película' : 'películas'} con estos criterios.`)
  }
  return { picks, relaxed, notes }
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
