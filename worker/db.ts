import { mapAllWatchRegions, planSuggestions, type AvailabilityDraft } from './tmdb'
import type { MovieDraft } from './tmdb-client'
import type { MainCastMember, TmdbRegion } from './tmdb'

export type FilmsEnv = {
  SUPABASE_URL: string
  SUPABASE_SERVICE_ROLE_KEY: string
}

export type StoredMovie = {
  id: string
  tmdb_id: number | null
  imdb_id: string | null
  title: string
  year: number | null
}

type MovieWrite = {
  tmdb_id: number
  imdb_id: string | null
  title: string
  original_title: string | null
  original_language: string | null
  title_es: string | null
  title_pt: string | null
  title_en: string | null
  year: number | null
  country_code: string | null
  genres: string[]
  runtime: number | null
  overview: string | null
  poster_url: string | null
  backdrop_url: string | null
  trailer_url: string | null
  tmdb_vote_average: number | null
  director: string | null
  main_cast?: MainCastMember[]
  imdb_rating?: number
  rt_score?: number
  metascore?: number
  watch_providers?: Record<string, TmdbRegion>
}

export async function upsertMovie(
  env: FilmsEnv,
  draft: MovieDraft,
  ratings: { imdb_rating?: number; rt_score?: number; metascore?: number },
): Promise<StoredMovie> {
  const row: MovieWrite = {
    tmdb_id: draft.tmdb_id,
    imdb_id: draft.imdb_id,
    title: draft.title,
    original_title: draft.original_title,
    original_language: draft.original_language,
    title_es: draft.title_es,
    title_pt: draft.title_pt,
    title_en: draft.title_en,
    year: draft.year,
    country_code: draft.country_code,
    genres: draft.genres,
    runtime: draft.runtime,
    overview: draft.overview,
    poster_url: draft.poster_url,
    backdrop_url: draft.backdrop_url,
    trailer_url: draft.trailer_url,
    tmdb_vote_average: draft.tmdb_vote_average,
    director: draft.director,
    main_cast: draft.main_cast,
    watch_providers: draft.watch_providers,
  }
  if (ratings.imdb_rating != null) row.imdb_rating = ratings.imdb_rating
  if (ratings.rt_score != null) row.rt_score = ratings.rt_score
  if (ratings.metascore != null) row.metascore = ratings.metascore
  const rows = await rest<StoredMovie[]>(env, 'films_movies?on_conflict=tmdb_id', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
    body: JSON.stringify(row),
  })
  const movie = rows[0]
  if (!movie) throw new Error('Supabase no devolvió la película.')
  const countries = await listSyncedCountries(env)
  const availability = mapAllWatchRegions(draft.watch_providers, countries)
  await replaceAvailability(env, movie.id, availability, countries)
  return movie
}

export async function replaceAvailability(
  env: FilmsEnv,
  movieId: string,
  rows: AvailabilityDraft[],
  countries: string[],
): Promise<void> {
  const uniqueCountries = [...new Set(countries.map((code) => code.toUpperCase()).filter((code) => /^[A-Z]{2}$/.test(code)))]
  if (uniqueCountries.length === 0) return
  const filter = `movie_id=eq.${movieId}&country=in.(${uniqueCountries.join(',')})`
  const existing = await rest<{ provider: string; type: string; country: string }[]>(
    env,
    `films_availability?select=provider,type,country&${filter}`,
    { method: 'GET' },
  )
  const incoming = rows.filter((row) => uniqueCountries.includes(row.country))
  const before = new Set(existing.map((row) => `${row.country}:${row.provider}:${row.type}`))
  const after = new Set(incoming.map((row) => `${row.country}:${row.provider}:${row.type}`))
  const changes: Array<{ movie_id: string; country: string; provider: string; type: string; change: 'arrived' | 'left' }> = []
  for (const key of after) {
    if (before.has(key)) continue
    const [country, provider, type] = key.split(':') as [string, string, string]
    changes.push({ movie_id: movieId, country, provider, type, change: 'arrived' })
  }
  for (const key of before) {
    if (after.has(key)) continue
    const [country, provider, type] = key.split(':') as [string, string, string]
    changes.push({ movie_id: movieId, country, provider, type, change: 'left' })
  }
  await rest(env, `films_availability?${filter}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } })
  const checkedAt = new Date().toISOString()
  if (incoming.length > 0) {
    await rest(env, 'films_availability', {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify(
        incoming.map((row) => ({
          movie_id: movieId,
          provider: row.provider,
          type: row.type,
          price_eur: row.price_eur,
          url: row.url,
          country: row.country,
          checked_at: checkedAt,
        })),
      ),
    })
  }
  if (changes.length > 0) {
    await rest(env, 'films_availability_changes', {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify(changes),
    })
  }
  const names = new Map<string, string>()
  for (const row of incoming) {
    if (row.provider_name) names.set(row.provider, row.provider_name)
  }
  if (names.size > 0) {
    await rest(env, 'films_provider_names?on_conflict=slug', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify([...names].map(([slug, name]) => ({ slug, name }))),
    })
  }
}

export type MovieRegionRow = {
  id: string
  tmdb_id: number
  title: string
  watch_providers: Record<string, TmdbRegion> | null
}

export async function listCatalogForRegion(env: FilmsEnv): Promise<MovieRegionRow[]> {
  const rows = await restAll<{ id: string; tmdb_id: number | null; title: string; watch_providers: Record<string, TmdbRegion> | null }>(
    env,
    'films_movies?select=id,tmdb_id,title,watch_providers&tmdb_id=not.is.null',
  )
  return rows
    .filter((row): row is typeof row & { tmdb_id: number } => typeof row.tmdb_id === 'number')
    .map((row) => ({ id: row.id, tmdb_id: row.tmdb_id, title: row.title, watch_providers: row.watch_providers }))
}

export async function listSyncedCountries(env: FilmsEnv): Promise<string[]> {
  const rows = await rest<{ country: string }[]>(env, 'films_region_sync?select=country', { method: 'GET' })
  const codes = rows.map((row) => row.country).filter((code) => /^[A-Z]{2}$/.test(code))
  return codes.includes('PT') ? codes : ['PT', ...codes]
}

export async function findMovieByTmdbId(env: FilmsEnv, tmdbId: number): Promise<StoredMovie | null> {
  const rows = await rest<StoredMovie[]>(
    env,
    `films_movies?select=id,tmdb_id,imdb_id,title,year&tmdb_id=eq.${tmdbId}&limit=1`,
    { method: 'GET' },
  )
  return rows[0] ?? null
}

export type MovieCastRow = {
  id: string
  tmdb_id: number
  title: string
}

export async function listMoviesMissingCast(env: FilmsEnv, limit = 12): Promise<MovieCastRow[]> {
  const rows = await rest<Array<{ id: string; tmdb_id: number | null; title: string }>>(
    env,
    `films_movies?select=id,tmdb_id,title&tmdb_id=not.is.null&main_cast=is.null&order=created_at.asc&limit=${limit}`,
    { method: 'GET' },
  )
  return rows
    .filter((row): row is typeof row & { tmdb_id: number } => typeof row.tmdb_id === 'number')
    .map((row) => ({ id: row.id, tmdb_id: row.tmdb_id, title: row.title }))
}

export async function countCastCoverage(env: FilmsEnv): Promise<{ total: number; with_cast: number; missing: number }> {
  const [total, missing] = await Promise.all([
    restCount(env, 'films_movies?tmdb_id=not.is.null'),
    restCount(env, 'films_movies?tmdb_id=not.is.null&main_cast=is.null'),
  ])
  return { total, with_cast: Math.max(0, total - missing), missing }
}

export async function saveMainCast(env: FilmsEnv, id: string, main_cast: MainCastMember[]): Promise<void> {
  await rest(env, `films_movies?id=eq.${id}`, {
    method: 'PATCH',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({ main_cast }),
  })
}

export async function saveWatchProviders(
  env: FilmsEnv,
  rows: Array<{ id: string; watch_providers: Record<string, TmdbRegion> }>,
): Promise<void> {
  for (const row of rows) {
    await rest(env, `films_movies?id=eq.${row.id}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ watch_providers: row.watch_providers }),
    })
  }
}

export function inFilter(ids: string[]): string {
  return `(${ids.map((id) => `"${id}"`).join(',')})`
}

export type RegionSyncRow = {
  country: string
  status: 'pending' | 'ready' | 'error'
  checked_at: string | null
  movies_done: number
  movies_total: number
  error: string | null
}

export async function upsertRegionSync(env: FilmsEnv, row: RegionSyncRow): Promise<void> {
  await rest(env, 'films_region_sync?on_conflict=country', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify(row),
  })
}

export async function readRegionSync(env: FilmsEnv, country: string): Promise<RegionSyncRow | null> {
  const rows = await rest<RegionSyncRow[]>(
    env,
    `films_region_sync?select=country,status,checked_at,movies_done,movies_total,error&country=eq.${country}`,
    { method: 'GET' },
  )
  return rows[0] ?? null
}

export async function materializeCountryAvailability(
  env: FilmsEnv,
  country: string,
  movies: MovieRegionRow[],
): Promise<void> {
  const codes = [country.toUpperCase()]
  for (const movie of movies) {
    if (!movie.watch_providers) continue
    const rows = mapAllWatchRegions(movie.watch_providers, codes)
    await replaceAvailability(env, movie.id, rows, codes)
  }
}

export async function listStaleMovies(env: FilmsEnv, olderThanDays: number, limit = 200): Promise<StoredMovie[]> {
  const cutoff = new Date(Date.now() - olderThanDays * 24 * 60 * 60 * 1000).toISOString()
  return rest<StoredMovie[]>(
    env,
    `films_movies?select=id,tmdb_id,imdb_id,title,year&or=${encodeURIComponent(`(updated_at.lt."${cutoff}",original_language.is.null)`)}&order=updated_at.asc&limit=${limit}`,
    { method: 'GET' },
  )
}

export async function saveSuggestions(
  env: FilmsEnv,
  date: string,
  incoming: { movie_id: string; reason: string }[],
): Promise<{ movie_id: string; position: number }[]> {
  if (incoming.length === 0) return []
  const existing = await rest<{ movie_id: string; position: number; reason: string }[]>(
    env,
    `films_daily_suggestions?select=movie_id,position,reason&date=eq.${date}`,
    { method: 'GET' },
  )
  const plan = planSuggestions(existing, incoming).slice(0, 20)
  const previousReason = new Map(existing.map((row) => [row.movie_id, row.reason]))
  await rest(env, `films_daily_suggestions?date=eq.${date}`, {
    method: 'DELETE',
    headers: { Prefer: 'return=minimal' },
  })
  const rows = plan.flatMap((item) => {
    const reason = item.reason ?? previousReason.get(item.movie_id)
    if (!reason) return []
    return [{ date, movie_id: item.movie_id, position: item.position, reason }]
  })
  if (rows.length > 0) {
    await rest(env, 'films_daily_suggestions', {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify(rows),
    })
  }
  return plan
    .filter((item) => incoming.some((row) => row.movie_id === item.movie_id))
    .map((item) => ({ movie_id: item.movie_id, position: item.position }))
}

export type CinemaBillRow = {
  theater_id: string
  theater_name: string
  theater_slug: string
  city: string
  source_url: string
  films: unknown
  queue: unknown
  seen: unknown
  tmdb_cache: unknown
  phase: string
  fetched_at: string | null
}

export async function readCinemaBill(env: FilmsEnv, theaterId: string): Promise<CinemaBillRow | null> {
  const rows = await rest<CinemaBillRow[]>(
    env,
    `films_cinema_bill?theater_id=eq.${encodeURIComponent(theaterId)}&select=theater_id,theater_name,theater_slug,city,source_url,films,queue,seen,tmdb_cache,phase,fetched_at`,
    { method: 'GET' },
  )
  return rows[0] ?? null
}

export async function readCatalogRatings(
  env: FilmsEnv,
  tmdbIds: number[],
): Promise<
  Map<number, { imdb_id: string | null; imdb_rating: number | null; rt_score: number | null; metascore: number | null; overview: string | null; genres: string[] }>
> {
  const found = new Map<
    number,
    { imdb_id: string | null; imdb_rating: number | null; rt_score: number | null; metascore: number | null; overview: string | null; genres: string[] }
  >()
  const ids = [...new Set(tmdbIds.filter((id) => Number.isInteger(id) && id > 0))]
  if (ids.length === 0) return found
  // Solo las del cartel: el filtro acota la respuesta y no depende del tamaño del catálogo.
  const rows = await rest<
    Array<{
      tmdb_id: number | null
      imdb_id: string | null
      imdb_rating: number | string | null
      rt_score: number | string | null
      metascore: number | string | null
      overview: string | null
      genres: string[] | null
    }>
  >(
    env,
    `films_movies?select=tmdb_id,imdb_id,imdb_rating,rt_score,metascore,overview,genres&tmdb_id=in.(${ids.join(',')})`,
    { method: 'GET' },
  )
  for (const row of rows) {
    if (typeof row.tmdb_id !== 'number') continue
    const imdb = typeof row.imdb_rating === 'number' ? row.imdb_rating : row.imdb_rating == null ? null : Number(row.imdb_rating)
    const rt = typeof row.rt_score === 'number' ? row.rt_score : row.rt_score == null ? null : Number(row.rt_score)
    const meta = row.metascore == null ? null : Number(row.metascore)
    found.set(row.tmdb_id, {
      imdb_id: typeof row.imdb_id === 'string' ? row.imdb_id : null,
      imdb_rating: imdb != null && Number.isFinite(imdb) ? imdb : null,
      rt_score: rt != null && Number.isFinite(rt) ? rt : null,
      metascore: meta != null && Number.isInteger(meta) && meta >= 0 && meta <= 100 ? meta : null,
      overview: typeof row.overview === 'string' && row.overview.trim() ? row.overview.trim() : null,
      genres: Array.isArray(row.genres) ? row.genres.filter((genre): genre is string => typeof genre === 'string' && genre.trim() !== '') : [],
    })
  }
  return found
}

export async function writeCinemaBill(env: FilmsEnv, row: CinemaBillRow): Promise<void> {
  await rest(env, 'films_cinema_bill?on_conflict=theater_id', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify(row),
  })
}

/** Tamaño de página para leer tablas enteras: coincide con el max-rows por defecto de PostgREST en Supabase. */
export const REST_PAGE_SIZE = 1000

/**
 * GET de todas las filas que casan con `path`, en páginas de `pageSize` (order=id, limit/offset)
 * hasta que una venga corta. Evita el tope silencioso de filas de PostgREST.
 * `path` no debe llevar order, limit ni offset. Cada página es un subrequest.
 */
export async function restAll<T>(env: FilmsEnv, path: string, pageSize = REST_PAGE_SIZE): Promise<T[]> {
  if (/[?&](order|limit|offset)=/.test(path)) throw new Error('restAll pone order, limit y offset por su cuenta.')
  const separator = path.includes('?') ? '&' : '?'
  const rows: T[] = []
  for (let offset = 0; ; offset += pageSize) {
    const page = await rest<T[] | undefined>(env, `${path}${separator}order=id&limit=${pageSize}&offset=${offset}`, { method: 'GET' })
    const items = Array.isArray(page) ? page : []
    rows.push(...items)
    if (items.length < pageSize) return rows
  }
}

/** Cuántas filas casan con `path`, con `Prefer: count=exact` y sin traer ninguna (limit=0). */
export async function restCount(env: FilmsEnv, path: string): Promise<number> {
  const separator = path.includes('?') ? '&' : '?'
  const response = await restResponse(env, `${path}${separator}limit=0`, { method: 'GET', headers: { Prefer: 'count=exact' } })
  await response.body?.cancel()
  const total = parseContentRangeTotal(response.headers.get('Content-Range'))
  if (total == null) throw new Error('Supabase no devolvió el total (Content-Range).')
  return total
}

/** Total de una cabecera Content-Range de PostgREST (p. ej. «0-24/3573», o con el rango vacío si no hay filas); null si no lo trae. */
export function parseContentRangeTotal(header: string | null): number | null {
  const match = header?.match(/\/(\d+)\s*$/)
  return match ? Number(match[1]) : null
}

export async function rest<T = unknown>(env: FilmsEnv, path: string, init: RequestInit): Promise<T> {
  const response = await restResponse(env, path, init)
  if (response.status === 204) return undefined as T
  const text = await response.text()
  if (!text) return undefined as T
  return JSON.parse(text) as T
}

async function restResponse(env: FilmsEnv, path: string, init: RequestInit): Promise<Response> {
  const headers = new Headers(init.headers)
  headers.set('apikey', env.SUPABASE_SERVICE_ROLE_KEY)
  headers.set('Authorization', `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`)
  if (!headers.has('Content-Type') && init.body) headers.set('Content-Type', 'application/json')
  const response = await fetch(`${env.SUPABASE_URL}/rest/v1/${path}`, { ...init, headers })
  if (!response.ok) {
    const detail = await response.text()
    throw new Error(`Supabase ${response.status}: ${detail.slice(0, 300)}`)
  }
  return response
}
