import { isImdbId } from './imdb'
import { filmPageUrl, matchTitle, type NosListing, type NosSession } from './nos'
import { normalizeTitle } from './tmdb'

export const SUBREQUEST_BUDGET = 36
export const CINEMA_MAX_AGE_MS = 6 * 60 * 60 * 1000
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

export type Phase = 'ready' | 'sessions' | 'enrich'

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
  sessions: NosSession[]
  movie: StoredMovie | null
  tmdb_checked: boolean
}

export type SyncState = {
  phase: Phase
  fetched_at: string | null
  queue: NosListing[]
  films: BillFilm[]
  seen: string[]
  cache: Record<string, CacheEntry>
  /** fetched_at del último cartel ya volcado al catálogo (films_movies). */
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
  list: () => Promise<NosListing[]>
  sessions: (listing: NosListing) => Promise<NosSession[]>
  enrich: (listing: NosListing) => Promise<StoredMovie | null>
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
  return { phase: 'ready', fetched_at: null, queue: [], films: [], seen: [], cache: {}, catalog_synced_for: null }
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

export function cacheKey(listing: Pick<NosListing, 'title' | 'originalTitle' | 'year'>): string {
  return `${normalizeTitle(matchTitle(listing))}|${listing.year ?? ''}`
}

export function progressOf(state: SyncState, subrequests: number, now = Date.now()): CinemaProgress {
  const sessionPending = state.phase === 'sessions' ? state.queue.length : 0
  const enrichPending = state.films.filter((film) => !film.tmdb_checked).length
  const enrichDone = state.films.filter((film) => film.tmdb_checked).length
  return {
    phase: state.phase,
    done: state.phase === 'ready' ? state.films.length : state.seen.length + enrichDone,
    pending: state.phase === 'ready' ? 0 : sessionPending + enrichPending,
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
  const stale = !isFresh(state, now.getTime())
  const pendingWork = (film: (typeof state.films)[number]) =>
    needsRatings(film.movie, canFetchRemote) || needsSynopsis(film.movie)
  if (!stale && !state.films.some(pendingWork)) {
    await syncCatalog(state, io, budget)
    return state
  }

  if (state.phase === 'ready' && stale) {
    if (budget.remaining() < 2) return state
    state.queue = [...(await io.list())]
    state.phase = 'sessions'
    state.seen = []
    await io.save(state)
  } else if (state.phase === 'ready') {
    state.phase = 'enrich'
  }

  const failedEnrich = new Set<string>()
  while (state.phase === 'sessions' && state.queue.length > 0) {
    if (budget.remaining() < 2) return state
    const listing = state.queue[0]
    if (!listing) return state
    let sessions: NosSession[]
    try {
      sessions = await io.sessions(listing)
    } catch {
      return state
    }
    state.queue.shift()
    state.seen.push(listing.nosId)
    const upcoming = sessions.filter((session) => session.date >= lisbonToday(now))
    if (upcoming.length > 0) upsertFilm(state, listing, upcoming, now.getTime())
    else state.films = state.films.filter((film) => film.nos_id !== listing.nosId)
    await io.save(state)
  }

  if (state.phase === 'sessions' && state.queue.length === 0) {
    if (budget.remaining() < 1) return state
    const seen = new Set(state.seen)
    state.films = sortFilms(state.films.filter((film) => seen.has(film.nos_id)))
    state.phase = 'enrich'
    await io.save(state)
  }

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
        state.cache[cacheKey(listingFromFilm(pendingRatings))] = { movie: rated, at: now.toISOString() }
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
        state.cache[cacheKey(listingFromFilm(pendingSynopsis))] = { movie: filled, at: now.toISOString() }
        if (budget.remaining() < 1) return state
        state.films = sortFilms(state.films)
        await io.save(state)
        continue
      }
      const previousFetched = state.fetched_at
      state.phase = 'ready'
      state.fetched_at = now.toISOString()
      state.queue = []
      if (budget.remaining() < 1) {
        state.phase = 'enrich'
        state.fetched_at = previousFetched
        return state
      }
      await io.save(state)
      await syncCatalog(state, io, budget)
      return state
    }
    const listing = listingFromFilm(next)
    const key = cacheKey(listing)
    const cached = usableCache(state.cache[key], now.getTime())
    if (cached) {
      if (budget.remaining() < 1) return state
      next.movie = cached.movie
      next.tmdb_checked = true
      state.films = sortFilms(state.films)
      await io.save(state)
      continue
    }
    if (budget.remaining() < 5) return state
    let movie: StoredMovie | null
    try {
      movie = await io.enrich(listing)
    } catch {
      failedEnrich.add(next.nos_id)
      continue
    }
    state.cache[key] = { movie, at: now.toISOString() }
    next.movie = movie
    next.tmdb_checked = true
    state.films = sortFilms(state.films)
    await io.save(state)
  }
  return state
}

function upsertFilm(state: SyncState, listing: NosListing, sessions: NosSession[], now: number): void {
  const previous = state.films.find((film) => film.nos_id === listing.nosId)
  const cached = usableCache(state.cache[cacheKey(listing)], now)
  const movie = cached ? cached.movie : previous?.tmdb_checked ? previous.movie : null
  const checked = Boolean(cached) || Boolean(previous?.tmdb_checked)
  const film: BillFilm = {
    nos_id: listing.nosId,
    nos_title: listing.title,
    nos_original_title: listing.originalTitle,
    nos_url: filmPageUrl(listing.detailPath),
    nos_poster_url: listing.posterUrl,
    nos_genre: listing.genre,
    nos_synopsis: listing.synopsis,
    year: listing.year,
    sessions,
    movie,
    tmdb_checked: checked,
  }
  state.films = sortFilms([...state.films.filter((item) => item.nos_id !== listing.nosId), film])
}

function usableCache(entry: CacheEntry | undefined, now: number): CacheEntry | null {
  if (!entry) return null
  if (entry.movie) return entry
  const at = Date.parse(entry.at)
  if (!Number.isFinite(at) || now - at >= MISS_TTL_MS) return null
  return entry
}

function listingFromFilm(film: BillFilm): NosListing {
  return {
    nosId: film.nos_id,
    aggregateId: film.nos_id,
    title: film.nos_title,
    originalTitle: film.nos_original_title,
    detailPath: film.nos_url,
    posterUrl: film.nos_poster_url,
    genre: film.nos_genre,
    year: film.year,
    synopsis: film.nos_synopsis,
  }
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
    queue: [...input.queue],
    films: input.films.map((film) => ({ ...film, sessions: [...film.sessions] })),
    seen: [...input.seen],
    cache: { ...input.cache },
    catalog_synced_for: input.catalog_synced_for,
  }
}

export function lisbonToday(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Lisbon' }).format(now)
}
