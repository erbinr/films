import { syncCinemaCatalog } from './cinema-catalog'
import { readCatalogRatings, readCinemaBill, writeCinemaBill, type CinemaBillRow, type FilmsEnv } from './db'
import { FORUM_MADEIRA, listingsFromGraphql, matchTitle, sessionsForTheater, sessionsUrl, theaterMoviesUrl, type NosListing } from './nos'
import { isImdbId, parseImdbDatasetRatings } from './imdb'
import { omdbLookups, parseOmdbBody, type OmdbLookup, type OmdbScores } from './omdb'
import { RT_PAGE_HEADERS, WIKIDATA_UA, parseRtTomatometer, parseWikidataRtSlug } from './rt'
import { pickSynopsis } from './synopsis'
import {
  Budget,
  RATINGS_REVISION,
  advanceSync,
  emptySync,
  lisbonToday,
  needsRatings,
  progressOf,
  type BillFilm,
  type CacheEntry,
  type CinemaProgress,
  type Phase,
  type StoredMovie,
  type SyncState,
} from './cinema-sync'
import {
  imageUrl,
  pickCountry,
  pickEnglishTrailer,
  pickSearchHit,
  releaseYear,
  translationTitle,
  type TmdbSearchMovie,
  type TmdbTranslation,
  type TmdbVideo,
  TMDB_API,
} from './tmdb'

type CinemaEnv = FilmsEnv & { TMDB_READ_TOKEN: string; OMDB_API_KEY?: string }

export type CinemaPublic = CinemaProgress & {
  theater: {
    id: string
    name: string
    slug: string
    city: string
    source_url: string
  }
  fetched_at: string | null
  stale: boolean
  films: BillFilm[]
}

let inflight: Promise<CinemaProgress> | null = null

export async function readCinemaPublic(env: FilmsEnv): Promise<CinemaPublic> {
  try {
    return toPublic(await loadState(env), 0)
  } catch (error) {
    console.error(JSON.stringify({ message: 'cinema read failed', error: error instanceof Error ? error.message : 'unknown' }))
    return toPublic(emptySync(), 0)
  }
}

export function advanceCinema(env: CinemaEnv): Promise<CinemaProgress> {
  if (inflight) return inflight
  inflight = runAdvance(env).finally(() => {
    inflight = null
  })
  return inflight
}

async function runAdvance(env: CinemaEnv): Promise<CinemaProgress> {
  const budget = new Budget()
  if (!budget.charge()) return progressOf(emptySync(), 0)
  const state = await loadState(env)
  const canFetchRemote = true
  const imdbDataset = await loadImdbDataset(state, budget, canFetchRemote)
  const billIds = state.films.map((film) => film.movie?.tmdb_id).filter((id): id is number => typeof id === 'number')
  const catalogRows = catalogLookup(env, budget, billIds)
  const next = await advanceSync(state, ioFor(env, budget, imdbDataset, catalogRows), budget, new Date(), canFetchRemote)
  const progress = progressOf(next, budget.used)
  console.log(JSON.stringify({ message: 'cinema batch', ...progress }))
  return progress
}

async function loadImdbDataset(state: SyncState, budget: Budget, canFetchRemote: boolean): Promise<Map<string, number>> {
  if (!canFetchRemote) return new Map()
  const ids = [...new Set(
    state.films
      .map((film) => film.movie?.imdb_id)
      .filter((id): id is string => isImdbId(id)),
  )]
  if (ids.length === 0) return new Map()
  if (!state.films.some((film) => needsRatings(film.movie, canFetchRemote))) return new Map()
  if (!budget.charge()) return new Map()
  const url = new URL('https://api.agregarr.org/api/ratings')
  for (const id of ids) url.searchParams.append('id', id)
  const response = await fetch(url, {
    headers: { Accept: 'application/json', 'User-Agent': 'FilmsCinema/0.6.7 (https://films.erbinr.com)' },
  })
  if (!response.ok) {
    console.log(JSON.stringify({ message: 'imdb dataset failed', status: response.status, ids: ids.length }))
    return new Map()
  }
  const scores = parseImdbDatasetRatings(await response.json())
  console.log(JSON.stringify({ message: 'imdb dataset', ids: ids.length, hits: scores.size }))
  return scores
}

function ioFor(env: CinemaEnv, budget: Budget, imdbDataset: Map<string, number>, catalogRows: CatalogLookup) {
  return {
    async list() {
      const payload = await nosOnce(theaterMoviesUrl(FORUM_MADEIRA.theaterId), budget)
      return listingsFromGraphql(payload)
    },
    async sessions(listing: NosListing) {
      try {
        const payload = await nosOnce(sessionsUrl(listing.aggregateId), budget)
        return sessionsForTheater(payload, FORUM_MADEIRA.theaterId)
      } catch (error) {
        if (statusOf(error) === 404) return []
        throw error
      }
    },
    async enrich(listing: NosListing) {
      return enrichListing(env.TMDB_READ_TOKEN, listing, budget)
    },
    ratings: ratingsFor(env, budget, imdbDataset, catalogRows),
    synopsis: synopsisFor(env, budget, catalogRows),
    async catalog(films: BillFilm[], cache: Record<string, CacheEntry>) {
      if (!budget.charge()) throw new Error('presupuesto')
      const result = await syncCinemaCatalog(env, films, cache)
      console.log(JSON.stringify({ message: 'cinema catalog', ...result }))
    },
    async save(state: SyncState) {
      if (!budget.charge()) throw new Error('presupuesto')
      await writeCinemaBill(env, serialize(state))
    },
  }
}

async function enrichListing(token: string, listing: NosListing, budget: Budget): Promise<StoredMovie | null> {
  const title = matchTitle(listing)
  let tmdbId = await searchMovie(token, title, listing.year, budget)
  if (tmdbId == null && listing.year != null) tmdbId = await searchMovie(token, title, null, budget)
  if (tmdbId == null) return null
  const details = (await tmdbOnce(
    token,
    `/movie/${tmdbId}?language=es-ES&append_to_response=credits,translations,external_ids`,
    budget,
  )) as Details | null
  const videos = (await tmdbOnce(token, `/movie/${tmdbId}/videos?language=en-US`, budget)) as { results?: TmdbVideo[] } | null
  if (!details) return null
  const translations = details.translations?.translations ?? []
  const original = details.original_title?.trim() || details.title?.trim() || title
  const directors = (details.credits?.crew ?? [])
    .filter((person) => person.job === 'Director' && person.name)
    .map((person) => person.name as string)
  const vote = typeof details.vote_average === 'number' ? Math.round(details.vote_average * 10) / 10 : null
  const country = pickCountry(details)
  const overview = details.overview?.trim() ? details.overview.trim() : null
  return {
    tmdb_id: tmdbId,
    title: original,
    original_title: original,
    original_language: details.original_language?.trim().toLowerCase() || null,
    title_es: translationTitle(translations, 'es', ['ES', 'MX']) ?? blank(details.title),
    title_pt: translationTitle(translations, 'pt', ['PT', 'BR']),
    title_en: translationTitle(translations, 'en', ['US', 'GB']),
    year: releaseYear(details.release_date),
    runtime: runtimeOf(details.runtime),
    genres: (details.genres ?? []).map((genre) => genre.name).filter((name): name is string => Boolean(name)),
    poster_url: imageUrl(details.poster_path, 'w780'),
    trailer_url: pickEnglishTrailer(videos?.results ?? []),
    tmdb_vote_average: vote,
    director: directors.length > 0 ? directors.join(', ') : null,
    imdb_id: imdbId(details.external_ids?.imdb_id),
    imdb_rating: null,
    rt_score: null,
    metascore: null,
    country_code: country.code,
    country_name: country.name,
    ratings_source: null,
    ratings_checked_at: null,
    ratings_revision: null,
    overview,
    synopsis_source: overview ? 'tmdb-es' : null,
  }
}

async function searchMovie(token: string, title: string, year: number | null, budget: Budget): Promise<number | null> {
  const params = new URLSearchParams({ query: title, include_adult: 'false', language: 'es-ES' })
  if (year != null) params.set('year', String(year))
  const payload = (await tmdbOnce(token, `/search/movie?${params.toString()}`, budget)) as { results?: TmdbSearchMovie[] } | null
  return pickSearchHit(payload?.results ?? [], title, year ?? undefined)?.id ?? null
}

type Details = {
  title?: string
  original_title?: string
  original_language?: string
  release_date?: string
  runtime?: number | null
  poster_path?: string | null
  vote_average?: number
  genres?: { name?: string }[]
  credits?: { crew?: { job?: string; name?: string }[] }
  translations?: { translations?: TmdbTranslation[] }
  overview?: string
  external_ids?: { imdb_id?: string | null }
  production_countries?: { iso_3166_1?: string; name?: string }[]
  origin_country?: string[]
}

type CatalogRow = {
  imdb_id: string | null
  imdb_rating: number | null
  rt_score: number | null
  metascore: number | null
  overview: string | null
  genres: string[]
}

type CatalogLookup = (tmdbId: number) => Promise<CatalogRow | undefined>

/**
 * Notas y sinopsis que ya hay en el catálogo, solo de las películas del cartel (tmdb_id=in.(…)),
 * así no depende del tamaño de films_movies. La primera consulta pide todo el cartel conocido;
 * si luego aparece una película nueva, se pide solo esa. Lo comparten notas y sinopsis.
 */
export function catalogLookup(env: FilmsEnv, budget: Budget, billIds: number[]): CatalogLookup {
  const asked = new Set<number>()
  const rows = new Map<number, CatalogRow>()
  return async (tmdbId) => {
    if (!asked.has(tmdbId)) {
      const ids = [...new Set([tmdbId, ...billIds])].filter((id) => !asked.has(id))
      if (!budget.charge()) throw new Error('presupuesto')
      const found = await readCatalogRatings(env, ids)
      for (const id of ids) asked.add(id)
      for (const [id, row] of found) rows.set(id, row)
    }
    return rows.get(tmdbId)
  }
}

function ratingsFor(env: CinemaEnv, budget: Budget, imdbDataset: Map<string, number>, catalog: CatalogLookup) {
  const rtSlugs = new Map<string, string | null>()
  return async (movie: StoredMovie): Promise<StoredMovie> => {
    const hit = await catalog(movie.tmdb_id)
    let current = movie
    let imdb = imdbId(movie.imdb_id) ?? imdbId(hit?.imdb_id)
    if (!imdb || !current.country_code || current.runtime === undefined) {
      const details = (await tmdbOnce(
        env.TMDB_READ_TOKEN,
        `/movie/${movie.tmdb_id}?language=es-ES&append_to_response=external_ids`,
        budget,
      )) as Details | null
      if (details) {
        imdb = imdb ?? imdbId(details.external_ids?.imdb_id)
        if (!current.country_code) {
          const country = pickCountry(details)
          current = { ...current, country_code: country.code, country_name: country.name }
        }
        if (current.runtime === undefined) current = { ...current, runtime: runtimeOf(details.runtime) }
      }
    }
    const catalogScores = Boolean(hit && (hit.imdb_rating != null || hit.rt_score != null))
    const refreshing = movie.ratings_source != null
    const checkedAt = new Date().toISOString()
    if (catalogScores && !refreshing && hit) {
      return {
        ...current,
        imdb_id: imdb,
        imdb_rating: hit.imdb_rating,
        rt_score: hit.rt_score,
        metascore: hit.metascore,
        ratings_source: 'catalog',
        ratings_checked_at: checkedAt,
        ratings_revision: RATINGS_REVISION,
      }
    }

    let imdbRating = current.imdb_rating
    let rtScore = current.rt_score
    let metascore = current.metascore ?? null
    if (catalogScores && hit) {
      imdbRating = imdbRating ?? hit.imdb_rating
      rtScore = rtScore ?? hit.rt_score
      metascore = metascore ?? hit.metascore
    }
    let source: StoredMovie['ratings_source'] = current.ratings_source ?? 'skipped'

    if (env.OMDB_API_KEY) {
      const scores = await firstOmdbScores(
        env.OMDB_API_KEY,
        omdbLookups({ ...current, imdb_id: imdb }),
        budget,
      )
      imdb = imdb ?? scores.imdb_id
      if (scores.imdb != null) imdbRating = scores.imdb
      if (scores.rt != null) rtScore = scores.rt
      if (scores.metascore != null) metascore = scores.metascore
      source = 'omdb'
    }

    if (imdb) {
      const direct = imdbDataset.get(imdb)
      if (direct != null) {
        imdbRating = direct
        source = 'imdb'
      } else if (imdbRating == null) {
        source = 'imdb'
      }
    }

    if (rtScore == null && imdb && budget.remaining() >= 3) {
      const tomatoes = await rtScoreFor(imdb, rtSlugs, budget)
      if (tomatoes != null) rtScore = tomatoes
    }

    return {
      ...current,
      imdb_id: imdb,
      imdb_rating: imdbRating,
      rt_score: rtScore,
      metascore,
      ratings_source: source,
      ratings_checked_at: checkedAt,
      ratings_revision: RATINGS_REVISION,
    }
  }
}


async function rtScoreFor(imdb: string, slugs: Map<string, string | null>, budget: Budget): Promise<number | null> {
  if (!slugs.has(imdb)) {
    if (!budget.charge()) return null
    slugs.set(imdb, await fetchRtSlug(imdb))
  }
  const slug = slugs.get(imdb)
  if (!slug) return null
  if (!budget.charge()) return null
  const response = await fetch(`https://www.rottentomatoes.com/${slug}`, { headers: RT_PAGE_HEADERS })
  if (!response.ok) return null
  return parseRtTomatometer(await response.text())
}

async function fetchRtSlug(imdb: string): Promise<string | null> {
  const url = new URL('https://query.wikidata.org/sparql')
  url.searchParams.set('query', `SELECT ?rt WHERE { ?item wdt:P345 "${imdb}" . ?item wdt:P1258 ?rt . } LIMIT 1`)
  url.searchParams.set('format', 'json')
  const response = await fetch(url, {
    headers: { Accept: 'application/sparql-results+json', 'User-Agent': WIKIDATA_UA },
  })
  if (!response.ok) return null
  return parseWikidataRtSlug((await response.json()) as Parameters<typeof parseWikidataRtSlug>[0])
}

async function firstOmdbScores(key: string, lookups: OmdbLookup[], budget: Budget): Promise<OmdbScores> {
  let last: OmdbScores = { imdb: null, rt: null, metascore: null, imdb_id: null }
  for (const lookup of lookups) {
    last = await omdbScores(key, lookup, budget)
    if (last.imdb != null || last.rt != null) return last
    if (last.imdb_id && 'imdbId' in lookup === false) {
      // Title search found the film but no scores yet; keep the id and stop.
      return last
    }
  }
  return last
}

function synopsisFor(env: CinemaEnv, budget: Budget, catalog: CatalogLookup) {
  return async (movie: StoredMovie, nosSynopsis: string | null): Promise<StoredMovie> => {
    const hit = await catalog(movie.tmdb_id)
    const genres = movie.genres.length > 0 ? movie.genres : (hit?.genres ?? [])
    if (hit?.overview) {
      return { ...movie, genres: genres.length > 0 ? genres : hit.genres, overview: hit.overview, synopsis_source: 'catalog' }
    }
    const es = await tmdbOverview(env.TMDB_READ_TOKEN, movie.tmdb_id, 'es-ES', budget)
    const pt = es.overview ? null : await tmdbOverview(env.TMDB_READ_TOKEN, movie.tmdb_id, 'pt-PT', budget)
    const en = es.overview || pt?.overview ? null : await tmdbOverview(env.TMDB_READ_TOKEN, movie.tmdb_id, 'en-US', budget)
    const picked = pickSynopsis({
      catalog: null,
      es: es.overview,
      pt: pt?.overview ?? null,
      en: en?.overview ?? null,
      nos: nosSynopsis,
    })
    const spanishGenres = es.genres.length > 0 ? es.genres : genres
    return { ...movie, genres: spanishGenres, overview: picked.overview, synopsis_source: picked.source }
  }
}

async function tmdbOverview(
  token: string,
  tmdbId: number,
  language: string,
  budget: Budget,
): Promise<{ overview: string | null; genres: string[] }> {
  const details = (await tmdbOnce(token, `/movie/${tmdbId}?language=${language}`, budget)) as Details | null
  const overview = details?.overview?.trim() ? details.overview.trim() : null
  const genres = (details?.genres ?? []).map((genre) => genre.name).filter((name): name is string => Boolean(name))
  return { overview, genres }
}


async function loadState(env: FilmsEnv): Promise<SyncState> {
  const row = await readCinemaBill(env, FORUM_MADEIRA.theaterId)
  return row ? parseState(row) : emptySync()
}

function parseState(row: CinemaBillRow): SyncState {
  const phase: Phase = row.phase === 'sessions' || row.phase === 'enrich' ? row.phase : 'ready'
  return {
    phase,
    fetched_at: row.fetched_at,
    queue: parseQueue(row.queue),
    films: parseFilms(row.films),
    seen: Array.isArray(row.seen) ? row.seen.filter((item): item is string => typeof item === 'string') : [],
    cache: parseCache(row.tmdb_cache),
    catalog_synced_for: typeof row.catalog_synced_for === 'string' ? row.catalog_synced_for : null,
  }
}

function serialize(state: SyncState): CinemaBillRow {
  return {
    theater_id: FORUM_MADEIRA.theaterId,
    theater_name: FORUM_MADEIRA.name,
    theater_slug: FORUM_MADEIRA.slug,
    city: FORUM_MADEIRA.city,
    source_url: FORUM_MADEIRA.sourceUrl,
    films: state.films,
    queue: state.queue,
    seen: state.seen,
    tmdb_cache: state.cache,
    phase: state.phase,
    fetched_at: state.fetched_at,
    catalog_synced_for: state.catalog_synced_for,
  }
}

function toPublic(state: SyncState, subrequests: number): CinemaPublic {
  const progress = progressOf(state, subrequests)
  const today = lisbonToday()
  const films = state.films
    .map((film) => ({ ...film, sessions: film.sessions.filter((session) => session.date >= today) }))
    .filter((film) => film.sessions.length > 0)
  return {
    ...progress,
    theater: {
      id: FORUM_MADEIRA.theaterId,
      name: FORUM_MADEIRA.name,
      slug: FORUM_MADEIRA.slug,
      city: FORUM_MADEIRA.city,
      source_url: FORUM_MADEIRA.sourceUrl,
    },
    fetched_at: state.fetched_at,
    stale: !progress.fresh,
    films,
  }
}

function parseQueue(value: unknown): NosListing[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) => {
    if (!item || typeof item !== 'object') return []
    const row = item as Partial<NosListing>
    if (typeof row.nosId !== 'string' || typeof row.aggregateId !== 'string' || typeof row.title !== 'string') return []
    if (typeof row.detailPath !== 'string') return []
    return [
      {
        nosId: row.nosId,
        aggregateId: row.aggregateId,
        title: row.title,
        originalTitle: typeof row.originalTitle === 'string' ? row.originalTitle : null,
        detailPath: row.detailPath,
        posterUrl: typeof row.posterUrl === 'string' ? row.posterUrl : null,
        genre: typeof row.genre === 'string' ? row.genre : null,
        year: typeof row.year === 'number' ? row.year : null,
        synopsis: typeof row.synopsis === 'string' ? row.synopsis : null,
      },
    ]
  })
}

function parseFilms(value: unknown): BillFilm[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) => {
    if (!item || typeof item !== 'object') return []
    const row = item as Partial<BillFilm>
    if (typeof row.nos_id !== 'string' || typeof row.nos_title !== 'string' || !Array.isArray(row.sessions)) return []
    return [
      {
        nos_id: row.nos_id,
        nos_title: row.nos_title,
        nos_original_title: typeof row.nos_original_title === 'string' ? row.nos_original_title : null,
        nos_url: typeof row.nos_url === 'string' ? row.nos_url : '',
        nos_poster_url: typeof row.nos_poster_url === 'string' ? row.nos_poster_url : null,
        nos_genre: typeof row.nos_genre === 'string' ? row.nos_genre : null,
        nos_synopsis: typeof row.nos_synopsis === 'string' ? row.nos_synopsis : null,
        year: typeof row.year === 'number' ? row.year : null,
        sessions: row.sessions.filter(isSession),
        movie: isMovie(row.movie) ? normalizeMovie(row.movie) : null,
        tmdb_checked: row.tmdb_checked === true,
      },
    ]
  })
}

function isSession(value: unknown): value is BillFilm['sessions'][number] {
  if (!value || typeof value !== 'object') return false
  const row = value as { date?: unknown; time?: unknown }
  return typeof row.date === 'string' && typeof row.time === 'string'
}

function isMovie(value: unknown): value is StoredMovie {
  if (!value || typeof value !== 'object') return false
  const row = value as Partial<StoredMovie>
  return typeof row.tmdb_id === 'number' && typeof row.title === 'string'
}

function parseCache(value: unknown): Record<string, CacheEntry> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  const cache: Record<string, CacheEntry> = {}
  for (const [key, entry] of Object.entries(value)) {
    if (!entry || typeof entry !== 'object') continue
    const row = entry as Partial<CacheEntry>
    if (typeof row.at !== 'string') continue
    cache[key] = { movie: isMovie(row.movie) ? normalizeMovie(row.movie) : null, at: row.at }
  }
  return cache
}

async function nosOnce(url: string, budget: Budget): Promise<unknown> {
  if (!budget.charge()) throw new Error('presupuesto')
  const response = await fetch(url, {
    headers: {
      Accept: 'application/json',
      'User-Agent': 'Films/0.6.3 (+https://films.erbinr.com)',
    },
  })
  const text = await response.text()
  if (!response.ok) {
    const error = new Error(`NOS ${response.status} en ${pathOf(url)}: ${text.slice(0, 160)}`) as Error & { status: number }
    error.status = response.status
    throw error
  }
  return JSON.parse(text) as unknown
}

async function tmdbOnce(token: string, path: string, budget: Budget): Promise<unknown> {
  if (!budget.charge()) throw new Error('presupuesto')
  const response = await fetch(`${TMDB_API}${path}`, {
    headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
  })
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`TMDB ${response.status}`)
  return response.json()
}

function statusOf(error: unknown): number {
  return error && typeof error === 'object' && 'status' in error && typeof error.status === 'number' ? error.status : 0
}

function pathOf(url: string): string {
  try {
    return new URL(url).pathname
  } catch {
    return url
  }
}

function normalizeMovie(movie: StoredMovie): StoredMovie {
  const source = movie.ratings_source
  return {
    ...movie,
    imdb_id: imdbId(movie.imdb_id),
    imdb_rating: scoreOrNull(movie.imdb_rating),
    rt_score: scoreOrNull(movie.rt_score),
    metascore: metascoreOrNull(movie.metascore),
    runtime: movie.runtime === undefined ? undefined : runtimeOf(movie.runtime),
    country_code: typeof movie.country_code === 'string' && /^[A-Z]{2}$/.test(movie.country_code) ? movie.country_code : null,
    country_name: typeof movie.country_name === 'string' && movie.country_name.trim() ? movie.country_name : null,
    ratings_source: source === 'catalog' || source === 'omdb' || source === 'imdb' || source === 'skipped' ? source : null,
    ratings_checked_at: checkedAt(movie.ratings_checked_at),
    ratings_revision: Number.isInteger(movie.ratings_revision) ? movie.ratings_revision : null,
    overview: typeof movie.overview === 'string' && movie.overview.trim() ? movie.overview.trim() : null,
    synopsis_source: synopsisSource(movie.synopsis_source),
    genres: Array.isArray(movie.genres) ? movie.genres.filter((genre) => typeof genre === 'string' && genre.trim() !== '') : [],
  }
}

// Metascore 0-100 entero; cualquier otra cosa cuenta como desconocido.
function metascoreOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 100 ? value : null
}

// Minutos de TMDB; 0 o valores raros cuentan como desconocido.
function runtimeOf(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 && value < 1000 ? value : null
}

function synopsisSource(value: unknown): StoredMovie['synopsis_source'] {
  if (value === 'catalog' || value === 'tmdb-es' || value === 'tmdb-pt' || value === 'tmdb-en' || value === 'nos' || value === 'none') {
    return value
  }
  return null
}

function scoreOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function imdbId(value: unknown): string | null {
  return isImdbId(value) ? value : null
}

function checkedAt(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const time = Date.parse(value)
  return Number.isFinite(time) ? new Date(time).toISOString() : null
}

async function omdbScores(key: string, lookup: OmdbLookup, budget: Budget): Promise<OmdbScores> {
  if (!budget.charge()) throw new Error('presupuesto')
  const url = new URL('https://www.omdbapi.com/')
  url.searchParams.set('apikey', key)
  url.searchParams.set('type', 'movie')
  if ('imdbId' in lookup) url.searchParams.set('i', lookup.imdbId)
  else {
    url.searchParams.set('t', lookup.title)
    if (lookup.year) url.searchParams.set('y', String(lookup.year))
  }
  const response = await fetch(url)
  if (!response.ok) throw new Error(`OMDb ${response.status}`)
  return parseOmdbBody((await response.json()) as Parameters<typeof parseOmdbBody>[0])
}

function blank(value: string | undefined): string | null {
  const trimmed = value?.trim()
  return trimmed ? trimmed : null
}
