import { isImdbId } from './imdb'
import { fold, titleLikeness, type Showing, type ShowSession } from './showtimes'
import { FORUM_MADEIRA } from './theater'

export const SUBREQUEST_BUDGET = 36
/** Los horarios se piden una vez al día: pasado este margen, el cartel se da por atrasado. */
export const CINEMA_MAX_AGE_MS = 30 * 60 * 60 * 1000
/** Hora de Lisboa a partir de la cual se piden los horarios del día. */
export const LIST_HOUR = 5
/** SerpApi da 250 búsquedas gratis al mes: con 3 intentos diarios como tope no se pasa de 93. */
export const LIST_ATTEMPTS = 3
export const LIST_RETRY_MS = 60 * 60 * 1000
export const RATINGS_RETRY_MS = 3 * 24 * 60 * 60 * 1000
export const RATINGS_REVISION = 3
const MISS_TTL_MS = 14 * 24 * 60 * 60 * 1000

export class Budget {
  used = 0
  readonly max: number
  constructor(max = SUBREQUEST_BUDGET) {
    this.max = max
  }
  remaining(): number {
    return this.max - this.used
  }
  charge(n = 1): boolean {
    if (this.used + n > this.max) return false
    this.used += n
    return true
  }
}

export type Phase = 'ready' | 'enrich'

export type StoredMovie = {
  tmdb_id: number
  title: string
  original_title: string | null
  original_language: string | null
  title_es: string | null
  title_pt: string | null
  title_en: string | null
  year: number | null
  runtime?: number | null
  genres: string[]
  poster_url: string | null
  trailer_url: string | null
  tmdb_vote_average: number | null
  director: string | null
  imdb_id: string | null
  imdb_rating: number | null
  rt_score: number | null
  // Opcional: las entradas guardadas antes de 0.17.0 no lo traen.
  metascore?: number | null
  country_code: string | null
  country_name: string | null
  ratings_source: 'catalog' | 'omdb' | 'imdb' | 'skipped' | null
  ratings_checked_at: string | null
  ratings_revision: number | null
  overview: string | null
  synopsis_source: 'catalog' | 'tmdb-es' | 'tmdb-pt' | 'tmdb-en' | 'nos' | 'none' | null
}

export type CacheEntry = {
  movie: StoredMovie | null
  at: string
}

export type BillFilm = {
  nos_id: string
  nos_title: string
  nos_original_title: string | null
  nos_url: string
  nos_poster_url: string | null
  nos_genre: string | null
  nos_synopsis: string | null
  year: number | null
  sessions: ShowSession[]
  movie: StoredMovie | null
  tmdb_checked: boolean
}

export type SyncState = {
  phase: Phase
  fetched_at: string | null
  films: BillFilm[]
  /** Últimas veces que se pidieron los horarios, para respetar el cupo aunque fallen (columna `seen`). */
  attempts: string[]
  cache: Record<string, CacheEntry>
  /** `fetched_at` del último cartel ya volcado al catálogo (films_movies). */
  catalog_synced_for: string | null
}

export type CinemaProgress = {
  phase: Phase
  done: number
  pending: number
  film_count: number
  fresh: boolean
  subrequests: number
}

export type SyncIO = {
  /** Horarios de Google. Sin ella (falta la clave, o visita a la web) solo se completan fichas. */
  list?: () => Promise<Showing[]>
  enrich: (film: BillFilm) => Promise<StoredMovie | null>
  ratings: (movie: StoredMovie) => Promise<StoredMovie>
  synopsis: (movie: StoredMovie, nosSynopsis: string | null) => Promise<StoredMovie>
  /** Vuelca el cartel cerrado (y las fichas de carteles anteriores de la caché) al catálogo permanente. Una llamada RPC. */
  catalog: (films: BillFilm[], cache: Record<string, CacheEntry>) => Promise<void>
  save: (state: SyncState) => Promise<void>
}

export function needsSynopsis(movie: StoredMovie | null): boolean {
  if (!movie) return false
  return movie.synopsis_source == null
}

export function needsRatings(movie: StoredMovie | null, canFetchRemote: boolean, now = Date.now()): boolean {
  if (!movie) return false
  if (movie.ratings_source == null) return true
  if (!canFetchRemote) return false
  const checked = movie.ratings_checked_at ? Date.parse(movie.ratings_checked_at) : NaN
  const checkedOnce = Number.isFinite(checked)
  // Missing checked_at: stamp a first remote pass (and fill RT if OMDb only had IMDb).
  if ((movie.ratings_revision ?? 0) < RATINGS_REVISION) return true
  if (!checkedOnce) return true
  if (now - checked >= RATINGS_RETRY_MS) return true
  // OMDb often lags on new releases; try a direct IMDb lookup once.
  if (isImdbId(movie.imdb_id) && movie.imdb_rating == null && movie.ratings_source !== 'imdb' && movie.ratings_source !== 'catalog') {
    return true
  }
  return false
}

export function emptySync(): SyncState {
  return { phase: 'ready', fetched_at: null, films: [], attempts: [], cache: {}, catalog_synced_for: null }
}

export function isCinemaStale(fetchedAt: string | null, now = Date.now()): boolean {
  if (!fetchedAt) return true
  const time = Date.parse(fetchedAt)
  return !Number.isFinite(time) || now - time >= CINEMA_MAX_AGE_MS
}

export function isFresh(state: SyncState, now = Date.now()): boolean {
  return state.phase === 'ready' && !isCinemaStale(state.fetched_at, now)
}

/** El cartel está cerrado y aún no se ha volcado al catálogo. */
export function needsCatalogSync(state: SyncState): boolean {
  if (state.phase !== 'ready' || !state.fetched_at) return false
  if (!state.films.some((film) => film.movie)) return false
  if (!state.catalog_synced_for) return true
  return Date.parse(state.catalog_synced_for) !== Date.parse(state.fetched_at)
}

// Una llamada al catálogo y otra para guardar la marca. Si falla, se reintenta en el siguiente tick.
async function syncCatalog(state: SyncState, io: SyncIO, budget: Budget): Promise<void> {
  if (!needsCatalogSync(state) || budget.remaining() < 2) return
  try {
    await io.catalog(state.films, state.cache)
  } catch (error) {
    console.error(JSON.stringify({ message: 'cinema catalog sync failed', error: error instanceof Error ? error.message : 'unknown' }))
    return
  }
  state.catalog_synced_for = state.fetched_at
  await io.save(state)
}

export function cacheKey(film: Pick<BillFilm, 'nos_title' | 'nos_original_title' | 'year'>): string {
  return `${fold(film.nos_original_title || film.nos_title)}|${film.year ?? ''}`
}

export function progressOf(state: SyncState, subrequests: number, now = Date.now()): CinemaProgress {
  const enrichPending = state.films.filter((film) => !film.tmdb_checked).length
  const enrichDone = state.films.filter((film) => film.tmdb_checked).length
  return {
    phase: state.phase,
    done: state.phase === 'ready' ? state.films.length : enrichDone,
    pending: state.phase === 'ready' ? 0 : enrichPending,
    film_count: state.films.length,
    fresh: isFresh(state, now),
    subrequests,
  }
}

export async function advanceSync(
  input: SyncState,
  io: SyncIO,
  budget: Budget,
  now = new Date(),
  canFetchRemote = false,
): Promise<SyncState> {
  const state = cloneState(input)
  if (io.list && needsList(state, now) && budget.remaining() >= 3) {
    // El intento se apunta antes de pedir: si la petición falla o se corta, también gasta cupo.
    state.attempts = [...state.attempts, now.toISOString()].slice(-LIST_ATTEMPTS)
    await io.save(state)
    applyShowtimes(state, await io.list(), now)
    await io.save(state)
  }

  const pendingWork = (film: BillFilm) => !film.tmdb_checked || needsRatings(film.movie, canFetchRemote) || needsSynopsis(film.movie)
  if (state.phase === 'ready') {
    if (!state.films.some(pendingWork)) {
      await syncCatalog(state, io, budget)
      return state
    }
    state.phase = 'enrich'
  }

  const failedEnrich = new Set<string>()
  while (state.phase === 'enrich') {
    const next = state.films.find((film) => !film.tmdb_checked && !failedEnrich.has(film.nos_id))
    if (!next) {
      if (state.films.some((film) => !film.tmdb_checked)) return state
      const pendingRatings = state.films.find((film) => needsRatings(film.movie, canFetchRemote))
      if (pendingRatings?.movie) {
        if (budget.remaining() < 8) return state
        let rated: StoredMovie
        try {
          rated = await io.ratings(pendingRatings.movie)
        } catch {
          return state
        }
        pendingRatings.movie = rated
        state.cache[cacheKey(pendingRatings)] = { movie: rated, at: now.toISOString() }
        if (budget.remaining() < 1) return state
        state.films = sortFilms(state.films)
        await io.save(state)
        continue
      }
      const pendingSynopsis = state.films.find((film) => needsSynopsis(film.movie))
      if (pendingSynopsis?.movie) {
        if (budget.remaining() < 5) return state
        let filled: StoredMovie
        try {
          filled = await io.synopsis(pendingSynopsis.movie, pendingSynopsis.nos_synopsis)
        } catch {
          return state
        }
        pendingSynopsis.movie = filled
        state.cache[cacheKey(pendingSynopsis)] = { movie: filled, at: now.toISOString() }
        if (budget.remaining() < 1) return state
        state.films = sortFilms(state.films)
        await io.save(state)
        continue
      }
      if (budget.remaining() < 1) return state
      state.phase = 'ready'
      await io.save(state)
      await syncCatalog(state, io, budget)
      return state
    }
    const key = cacheKey(next)
    const cached = usableCache(state.cache[key], now.getTime())
    if (cached) {
      if (budget.remaining() < 1) return state
      next.movie = cached.movie
      next.year ??= cached.movie?.year ?? null
      next.tmdb_checked = true
      state.films = sortFilms(state.films)
      await io.save(state)
      continue
    }
    if (budget.remaining() < 5) return state
    let movie: StoredMovie | null
    try {
      movie = await io.enrich(next)
    } catch {
      failedEnrich.add(next.nos_id)
      continue
    }
    state.cache[key] = { movie, at: now.toISOString() }
    next.movie = movie
    next.year ??= movie?.year ?? null
    next.tmdb_checked = true
    state.films = sortFilms(state.films)
    await io.save(state)
  }
  return state
}

/** Toca pedir los horarios: una vez al día desde LIST_HOUR, con pocos reintentos espaciados. */
export function needsList(state: Pick<SyncState, 'fetched_at' | 'attempts'>, now = new Date()): boolean {
  const today = lisbonToday(now)
  if (state.fetched_at && lisbonToday(new Date(state.fetched_at)) >= today) return false
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Lisbon', hour: '2-digit', hourCycle: 'h23' }).format(now))
  if (hour < LIST_HOUR) return false
  const attempts = state.attempts.map((at) => Date.parse(at)).filter((at) => lisbonToday(new Date(at)) === today)
  return attempts.length < LIST_ATTEMPTS && now.getTime() - Math.max(0, ...attempts) >= LIST_RETRY_MS
}

const SAME_TITLE = 0.8

/**
 * Cambia el cartel por el que da Google. Cada película conserva su ficha y su id si ya estaba (o si está en la caché).
 * Google manda en los días que cubre. Fuera de ellos vale lo guardado: después, óperas y preestrenos; antes, el día de hoy
 * si esta vez Google empieza en mañana (ayer ya venía como «Amanhã»). Los días pasados no se guardan.
 */
export function applyShowtimes(state: SyncState, showings: Showing[], now: Date): void {
  const today = lisbonToday(now)
  const days = showings.flatMap((showing) => showing.sessions.map((session) => session.date)).sort()
  const [firstDay = today, lastDay = today] = [days[0], days.at(-1)]
  const uncovered = (film: BillFilm) =>
    film.sessions.filter(({ date }) => date > lastDay || (date === today && date < firstDay))
  const previous = [...state.films]
  const films = showings.map((showing): BillFilm => {
    const known = takeBest(previous, showing.title, filmTitles)
    if (known) return { ...known, sessions: bySessionTime([...showing.sessions, ...uncovered(known)]) }
    const film: BillFilm = {
      nos_id: `google-${fold(showing.title).replaceAll(' ', '-')}`,
      nos_title: showing.title,
      nos_original_title: null,
      nos_url: FORUM_MADEIRA.sourceUrl,
      nos_poster_url: null,
      nos_genre: null,
      nos_synopsis: null,
      year: null,
      sessions: showing.sessions,
      movie: null,
      tmdb_checked: false,
    }
    const cached = takeBest(Object.values(state.cache), showing.title, (entry) => movieTitles(entry.movie))?.movie
    return cached ? { ...film, movie: cached, year: cached.year, tmdb_checked: true } : film
  })
  const kept = previous.map((film) => ({ ...film, sessions: uncovered(film) })).filter((film) => film.sessions.length > 0)
  state.films = sortFilms([...films, ...kept])
  state.fetched_at = now.toISOString()
  state.phase = 'enrich'
}

function bySessionTime(sessions: ShowSession[]): ShowSession[] {
  return sessions.sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`))
}

/** Saca de la lista lo que mejor casa con el título, si se parece bastante. */
function takeBest<T>(items: T[], title: string, titlesOf: (item: T) => string[]): T | null {
  let best = { score: 0, at: -1 }
  items.forEach((item, at) => {
    const score = Math.max(0, ...titlesOf(item).map((value) => titleLikeness(title, value)))
    if (score > best.score) best = { score, at }
  })
  return best.score >= SAME_TITLE ? (items.splice(best.at, 1)[0] ?? null) : null
}

function filmTitles(film: BillFilm): string[] {
  return [film.nos_title, film.nos_original_title ?? '', ...movieTitles(film.movie)]
}

function movieTitles(movie: StoredMovie | null): string[] {
  return movie ? [movie.title, movie.original_title, movie.title_pt, movie.title_es, movie.title_en].filter((title) => title != null) : []
}

function usableCache(entry: CacheEntry | undefined, now: number): CacheEntry | null {
  if (!entry) return null
  if (entry.movie) return entry
  const at = Date.parse(entry.at)
  if (!Number.isFinite(at) || now - at >= MISS_TTL_MS) return null
  return entry
}

function sortFilms(films: BillFilm[]): BillFilm[] {
  return [...films].sort((a, b) => {
    const left = a.sessions[0] ? `${a.sessions[0].date} ${a.sessions[0].time}` : '9'
    const right = b.sessions[0] ? `${b.sessions[0].date} ${b.sessions[0].time}` : '9'
    return left.localeCompare(right) || a.nos_title.localeCompare(b.nos_title, 'es')
  })
}

function cloneState(input: SyncState): SyncState {
  return {
    phase: input.phase,
    fetched_at: input.fetched_at,
    films: input.films.map((film) => ({ ...film, sessions: [...film.sessions] })),
    attempts: [...input.attempts],
    cache: { ...input.cache },
    catalog_synced_for: input.catalog_synced_for,
  }
}

export function lisbonToday(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Lisbon' }).format(now)
}
