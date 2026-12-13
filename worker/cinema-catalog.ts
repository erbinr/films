import type { BillFilm, CacheEntry, StoredMovie } from './cinema-sync'
import { rest, type FilmsEnv } from './db'
import { isImdbId } from './imdb'

/** Fila que recibe films_cinema_catalog_sync: solo columnas de films_movies, ya validadas. */
export type CinemaCatalogRow = {
  tmdb_id: number
  imdb_id: string | null
  title: string
  original_title: string | null
  original_language: string | null
  title_es: string | null
  title_pt: string | null
  title_en: string | null
  year: number | null
  runtime: number | null
  genres: string[]
  overview: string | null
  poster_url: string | null
  trailer_url: string | null
  imdb_rating: number | null
  rt_score: number | null
  metascore: number | null
  tmdb_vote_average: number | null
  director: string | null
  country_code: string | null
}

export type CinemaCatalogPayload = { p_movies: CinemaCatalogRow[]; p_on_bill: number[] }

export type CinemaCatalogResult = {
  inserted: number
  entered: number
  rated: number
  left: number
  hidden: number
}

/**
 * Del cartel cerrado a la petición RPC. Solo entran las películas con ficha TMDB: sin tmdb_id no hay
 * forma de unificarlas después con la misma película en streaming. Los valores que romperían un check
 * de films_movies se mandan a null, para que una ficha rara no tumbe el volcado entero.
 *
 * También van las fichas de la caché TMDB del cine (películas de carteles anteriores): entran en
 * p_movies pero no en p_on_bill, así que se guardan ya fuera de cartelera. Las que ya existen no se tocan.
 */
export function catalogPayload(films: BillFilm[], cache: Record<string, CacheEntry> = {}): CinemaCatalogPayload {
  const byTmdb = new Map<number, CinemaCatalogRow>()
  for (const film of films) {
    const row = film.movie && !isExcluded(film.movie) ? catalogRow(film.movie) : null
    if (row && !byTmdb.has(row.tmdb_id)) byTmdb.set(row.tmdb_id, row)
  }
  const onBill = [...byTmdb.keys()]
  for (const entry of Object.values(cache)) {
    const row = entry.movie && !isExcluded(entry.movie) ? catalogRow(entry.movie) : null
    if (row && !byTmdb.has(row.tmdb_id)) byTmdb.set(row.tmdb_id, row)
  }
  return { p_movies: [...byTmdb.values()], p_on_bill: onBill }
}

// Las que la migración films_0006 sacó del catálogo a propósito (eventos que coló el refresh de 0.6.0).
// Mismo criterio que aquel delete: título u original que contenga los BTS, o «Wild Horse Nine» exacto.
const EXCLUDED_CONTAINS = ['bts world tour arirang in jakarta', 'bts world tour arirang in kaohsiung']
const EXCLUDED_EXACT = ['wild horse nine']

export function isExcluded(movie: Pick<StoredMovie, 'title' | 'original_title'>): boolean {
  return [movie.title, movie.original_title].some((value) => {
    if (typeof value !== 'string') return false
    const folded = value.trim().toLowerCase()
    return EXCLUDED_EXACT.includes(folded) || EXCLUDED_CONTAINS.some((needle) => folded.includes(needle))
  })
}

export function catalogRow(movie: StoredMovie): CinemaCatalogRow | null {
  if (!Number.isInteger(movie.tmdb_id) || movie.tmdb_id <= 0) return null
  const title = text(movie.title) ?? text(movie.original_title)
  if (!title) return null
  return {
    tmdb_id: movie.tmdb_id,
    imdb_id: isImdbId(movie.imdb_id) ? movie.imdb_id : null,
    title,
    original_title: text(movie.original_title),
    original_language: typeof movie.original_language === 'string' && /^[a-z]{2}$/.test(movie.original_language) ? movie.original_language : null,
    title_es: text(movie.title_es),
    title_pt: text(movie.title_pt),
    title_en: text(movie.title_en),
    year: intIn(movie.year, 1888, 2100),
    runtime: intIn(movie.runtime, 1, 1000),
    genres: Array.isArray(movie.genres) ? movie.genres.filter((genre) => typeof genre === 'string' && genre.trim() !== '') : [],
    overview: text(movie.overview),
    poster_url: text(movie.poster_url),
    trailer_url: text(movie.trailer_url),
    imdb_rating: tenth(movie.imdb_rating),
    rt_score: intIn(movie.rt_score, 0, 100),
    metascore: intIn(movie.metascore, 0, 100),
    tmdb_vote_average: tenth(movie.tmdb_vote_average),
    director: text(movie.director),
    country_code: typeof movie.country_code === 'string' && /^[A-Z]{2}$/.test(movie.country_code) ? movie.country_code : null,
  }
}

export async function syncCinemaCatalog(
  env: FilmsEnv,
  films: BillFilm[],
  cache: Record<string, CacheEntry>,
): Promise<CinemaCatalogResult> {
  return rest<CinemaCatalogResult>(env, 'rpc/films_cinema_catalog_sync', {
    method: 'POST',
    body: JSON.stringify(catalogPayload(films, cache)),
  })
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

function intIn(value: unknown, min: number, max: number): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max ? value : null
}

// Notas 0-10 con un decimal (numeric(3,1) en films_movies).
function tenth(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 10) return null
  return Math.round(value * 10) / 10
}
