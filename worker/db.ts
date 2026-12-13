import { BudgetExhaustedError, type Meter } from './budget'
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

export type MovieWrite = {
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
  imdb_rating?: number | null
  rt_score?: number | null
  metascore?: number | null
  watch_providers?: Record<string, TmdbRegion>
}

export type Ratings = { imdb_rating?: number | null; rt_score?: number | null; metascore?: number | null }

/** Fila de films_movies a partir de la ficha de TMDB. Las notas que lleguen como undefined no se escriben (se conservan). */
export function movieRow(draft: MovieDraft, ratings: Ratings): MovieWrite {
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
  if (ratings.imdb_rating !== undefined) row.imdb_rating = ratings.imdb_rating
  if (ratings.rt_score !== undefined) row.rt_score = ratings.rt_score
  if (ratings.metascore !== undefined) row.metascore = ratings.metascore
  return row
}

/** Agrupa filas por su juego de columnas: PostgREST exige las mismas claves en todas las filas de un POST. */
export function groupByKeys<T extends object>(rows: T[]): T[][] {
  const groups = new Map<string, T[]>()
  for (const row of rows) {
    const key = Object.keys(row).sort().join(',')
    const list = groups.get(key) ?? []
    list.push(row)
    groups.set(key, list)
  }
  return [...groups.values()]
}

/** Respuestas de PostgREST que señalan datos malos en alguna fila (no un fallo del servicio). */
export const ROW_ERROR_STATUSES = [400, 409, 422]

export type MovieUpsertFailure = {
  tmdb_id: number
  error: string
  /** No se pudo intentar fila a fila porque no quedaba presupuesto: sigue en la cola para la próxima pasada. */
  skipped: boolean
}

export type MovieUpsertResult = { stored: StoredMovie[]; failed: MovieUpsertFailure[] }

/**
 * Upsert de una tanda de películas por tmdb_id: un solo POST por juego de columnas (en el refresco, siempre uno).
 * Si PostgREST responde 400, 409 o 422, repite fila a fila con `rowMeter` para que una ficha mala no tumbe
 * a las demás. Las filas que ya no caben en el presupuesto vuelven como `skipped`.
 */
export async function upsertMovies(
  env: FilmsEnv,
  rows: MovieWrite[],
  meter?: Meter,
  rowMeter: Meter | undefined = meter,
): Promise<MovieUpsertResult> {
  const unique = [...new Map(rows.map((row) => [row.tmdb_id, row])).values()]
  const result: MovieUpsertResult = { stored: [], failed: [] }
  for (const group of groupByKeys(unique)) {
    try {
      result.stored.push(...(await postMovies(env, group, meter)))
      continue
    } catch (error) {
      if (!isRowError(error)) throw error
      if (group.length === 1) {
        result.failed.push({ tmdb_id: (group[0] as MovieWrite).tmdb_id, error: (error as Error).message, skipped: false })
        continue
      }
    }
    // Lote rechazado por datos: fila a fila, mientras quede presupuesto.
    let outOfBudget = false
    for (const row of group) {
      if (!outOfBudget) {
        try {
          result.stored.push(...(await postMovies(env, [row], rowMeter)))
          continue
        } catch (rowError) {
          if (rowError instanceof BudgetExhaustedError) outOfBudget = true
          else if (isRowError(rowError)) {
            result.failed.push({ tmdb_id: row.tmdb_id, error: (rowError as Error).message, skipped: false })
            continue
          } else throw rowError
        }
      }
      result.failed.push({ tmdb_id: row.tmdb_id, error: 'Sin presupuesto para repetirla sola en esta pasada.', skipped: true })
    }
  }
  return result
}

function isRowError(error: unknown): boolean {
  return error instanceof SupabaseError && ROW_ERROR_STATUSES.includes(error.status)
}

async function postMovies(env: FilmsEnv, rows: MovieWrite[], meter?: Meter): Promise<StoredMovie[]> {
  const saved = await rest<StoredMovie[]>(
    env,
    'films_movies?on_conflict=tmdb_id&select=id,tmdb_id,imdb_id,title,year',
    {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
      body: JSON.stringify(rows),
    },
    meter,
  )
  return saved ?? []
}

export type OfferKey = { provider: string; type: string; country: string }

export type AvailabilityChange = OfferKey & { movie_id: string; change: 'arrived' | 'left' }

export type AvailabilityDiff = {
  /** Lo que hay ahora en TMDB, sin duplicados: se escribe con upsert (refresca url y checked_at). */
  upsert: AvailabilityDraft[]
  /** Ofertas que estaban y ya no: las únicas que se borran. */
  gone: OfferKey[]
  changes: AvailabilityChange[]
}

export function normalizeCountries(countries: string[]): string[] {
  return [...new Set(countries.map((code) => code.toUpperCase()).filter((code) => /^[A-Z]{2}$/.test(code)))]
}

const offerKey = (row: OfferKey) => `${row.country}:${row.provider}:${row.type}`

/**
 * Diff de disponibilidad de una película en los países sincronizados.
 * Mantiene la semántica de siempre de films_availability_changes: arrived = está ahora y no estaba; left = estaba y ya no.
 */
export function diffAvailability(
  movieId: string,
  existing: OfferKey[],
  incoming: AvailabilityDraft[],
  countries: string[],
): AvailabilityDiff {
  const codes = normalizeCountries(countries)
  const now = new Map<string, AvailabilityDraft>()
  for (const row of incoming) {
    if (!codes.includes(row.country)) continue
    const key = offerKey(row)
    if (!now.has(key)) now.set(key, row)
  }
  const before = new Map<string, OfferKey>()
  for (const row of existing) {
    if (!codes.includes(row.country)) continue
    before.set(offerKey(row), { provider: row.provider, type: row.type, country: row.country })
  }
  const changes: AvailabilityChange[] = []
  for (const [key, row] of now) {
    if (before.has(key)) continue
    changes.push({ movie_id: movieId, country: row.country, provider: row.provider, type: row.type, change: 'arrived' })
  }
  const gone: OfferKey[] = []
  for (const [key, row] of before) {
    if (now.has(key)) continue
    gone.push(row)
    changes.push({ movie_id: movieId, country: row.country, provider: row.provider, type: row.type, change: 'left' })
  }
  return { upsert: [...now.values()], gone, changes }
}

/** Filas por página al leer disponibilidad (el max-rows por defecto de Supabase es 1000). */
export const AVAILABILITY_PAGE = 1000
/** Ofertas por DELETE, para no alargar demasiado la URL. */
export const DELETE_CHUNK = 40

export type AvailabilitySyncResult = { upserted: number; removed: number; changes: number }

/**
 * Sincroniza la disponibilidad de una tanda de películas con pocas llamadas:
 * 1 GET de lo que hay, 1 upsert de todo lo actual, DELETE solo de lo que se fue, 1 POST de cambios y 1 de nombres.
 * Primero se escribe y luego se borra: si se corta a medias, una película nunca se queda sin plataformas.
 */
export async function syncAvailability(
  env: FilmsEnv,
  items: Array<{ movie_id: string; rows: AvailabilityDraft[] }>,
  countries: string[],
  meter?: Meter,
): Promise<AvailabilitySyncResult> {
  const codes = normalizeCountries(countries)
  const result: AvailabilitySyncResult = { upserted: 0, removed: 0, changes: 0 }
  if (codes.length === 0 || items.length === 0) return result
  const ids = [...new Set(items.map((item) => item.movie_id))]
  const existing = await readAvailability(env, ids, codes, meter)
  const byMovie = new Map<string, OfferKey[]>()
  for (const row of existing) {
    const list = byMovie.get(row.movie_id) ?? []
    list.push(row)
    byMovie.set(row.movie_id, list)
  }
  const checkedAt = new Date().toISOString()
  const upserts: Array<Record<string, unknown>> = []
  const gone: Array<OfferKey & { movie_id: string }> = []
  const changes: AvailabilityChange[] = []
  const names = new Map<string, string>()
  for (const item of items) {
    const diff = diffAvailability(item.movie_id, byMovie.get(item.movie_id) ?? [], item.rows, codes)
    for (const row of diff.upsert) {
      upserts.push({
        movie_id: item.movie_id,
        provider: row.provider,
        type: row.type,
        price_eur: row.price_eur,
        url: row.url,
        country: row.country,
        checked_at: checkedAt,
      })
      if (row.provider_name) names.set(row.provider, row.provider_name)
    }
    for (const row of diff.gone) gone.push({ movie_id: item.movie_id, ...row })
    changes.push(...diff.changes)
  }
  if (upserts.length > 0) {
    await rest(
      env,
      'films_availability?on_conflict=movie_id,provider,type,country',
      {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify(upserts),
      },
      meter,
    )
  }
  for (let index = 0; index < gone.length; index += DELETE_CHUNK) {
    const chunk = gone.slice(index, index + DELETE_CHUNK)
    await rest(env, `films_availability?or=${encodeURIComponent(offerFilter(chunk))}`, {
      method: 'DELETE',
      headers: { Prefer: 'return=minimal' },
    }, meter)
  }
  if (changes.length > 0) {
    await rest(env, 'films_availability_changes', {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify(changes),
    }, meter)
  }
  if (names.size > 0) {
    await rest(env, 'films_provider_names?on_conflict=slug', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify([...names].map(([slug, name]) => ({ slug, name }))),
    }, meter)
  }
  return { upserted: upserts.length, removed: gone.length, changes: changes.length }
}

/** Filtro PostgREST `or=(and(...),...)` que selecciona exactamente esas ofertas. */
export function offerFilter(rows: Array<OfferKey & { movie_id: string }>): string {
  const quote = (value: string) => `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
  const terms = rows.map(
    (row) =>
      `and(movie_id.eq.${row.movie_id},provider.eq.${quote(row.provider)},type.eq.${quote(row.type)},country.eq.${row.country})`,
  )
  return `(${terms.join(',')})`
}

async function readAvailability(
  env: FilmsEnv,
  movieIds: string[],
  countries: string[],
  meter?: Meter,
): Promise<Array<OfferKey & { movie_id: string }>> {
  const filter = `movie_id=in.(${movieIds.join(',')})&country=in.(${countries.join(',')})`
  const rows: Array<OfferKey & { movie_id: string }> = []
  for (let offset = 0; ; offset += AVAILABILITY_PAGE) {
    const page = await rest<Array<OfferKey & { movie_id: string }>>(
      env,
      `films_availability?select=movie_id,provider,type,country&${filter}&order=movie_id,country,provider,type&limit=${AVAILABILITY_PAGE}&offset=${offset}`,
      { method: 'GET' },
      meter,
    )
    rows.push(...(page ?? []))
    if (!page || page.length < AVAILABILITY_PAGE) return rows
  }
}

/** Una sola película (región, herramientas de admin). Misma lógica que la tanda. */
export async function replaceAvailability(
  env: FilmsEnv,
  movieId: string,
  rows: AvailabilityDraft[],
  countries: string[],
  meter?: Meter,
): Promise<void> {
  await syncAvailability(env, [{ movie_id: movieId, rows }], countries, meter)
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

export async function listSyncedCountries(env: FilmsEnv, meter?: Meter): Promise<string[]> {
  const rows = await rest<{ country: string }[]>(env, 'films_region_sync?select=country', { method: 'GET' }, meter)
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
  const items = movies
    .filter((movie) => movie.watch_providers)
    .map((movie) => ({ movie_id: movie.id, rows: mapAllWatchRegions(movie.watch_providers ?? undefined, codes) }))
  await syncAvailability(env, items, codes)
}

/** Lo que el refresco necesita de cada ficha vieja: sus títulos y notas guardados se reescriben tal cual si TMDB/OMDb no traen nada mejor. */
export type StaleMovie = StoredMovie & {
  original_language: string | null
  title_es: string | null
  title_pt: string | null
  title_en: string | null
  imdb_rating: number | null
  rt_score: number | null
  metascore: number | null
}

/**
 * Fichas por refrescar, las más antiguas primero (el trigger films_movies_touch_updated_at saca de la cola lo procesado).
 * Devuelve también cuántas quedan en total (count=exact), así no hace falta una segunda consulta.
 */
export async function listStaleMovies(
  env: FilmsEnv,
  olderThanDays: number,
  limit = 200,
  meter?: Meter,
): Promise<{ movies: StaleMovie[]; total: number }> {
  const cutoff = new Date(Date.now() - olderThanDays * 24 * 60 * 60 * 1000).toISOString()
  const { rows, total } = await restWithCount<Array<StaleMovie & { imdb_rating: number | string | null; rt_score: number | string | null }>>(
    env,
    `films_movies?select=id,tmdb_id,imdb_id,title,year,original_language,title_es,title_pt,title_en,imdb_rating,rt_score,metascore&or=${encodeURIComponent(`(updated_at.lt."${cutoff}",original_language.is.null)`)}&order=updated_at.asc&limit=${limit}`,
    meter,
  )
  const movies = rows.map((row) => ({
    ...row,
    imdb_rating: toNumber(row.imdb_rating),
    rt_score: toNumber(row.rt_score),
    metascore: toNumber(row.metascore),
  }))
  return { movies, total: total ?? movies.length }
}

export type FillCandidate = {
  id: string
  tmdb_id: number | null
  imdb_id: string | null
  title: string
  country_code: string | null
  metascore: number | null
}

/** Fichas sin país o sin Metascore, por id a partir de `after` (cursor: las que no se pueden completar no se repiten). */
export async function listFillCandidates(
  env: FilmsEnv,
  limit: number,
  after: string | null,
  meter?: Meter,
): Promise<{ movies: FillCandidate[]; total: number }> {
  const cursor = after ? `&id=gt.${after}` : ''
  const { rows, total } = await restWithCount<FillCandidate[]>(
    env,
    `films_movies?select=id,tmdb_id,imdb_id,title,country_code,metascore&or=(country_code.is.null,metascore.is.null)${cursor}&order=id.asc&limit=${limit}`,
    meter,
  )
  const movies = rows.map((row) => ({ ...row, metascore: toNumber(row.metascore) }))
  return { movies, total: total ?? movies.length }
}

/**
 * Marca como tocadas fichas que fallan siempre (p. ej. 404 en TMDB): el trigger films_movies_touch_updated_at
 * les pone updated_at = now() y pasan al final de la cola, así no bloquean a las demás. Un solo PATCH.
 */
export async function touchMovies(env: FilmsEnv, ids: string[], meter?: Meter): Promise<void> {
  if (ids.length === 0) return
  await rest(
    env,
    `films_movies?id=in.(${ids.join(',')})`,
    {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ updated_at: new Date().toISOString() }),
    },
    meter,
  )
}

/** De esos ids, los que siguen existiendo en films_movies. */
export async function existingMovieIds(env: FilmsEnv, ids: string[], meter?: Meter): Promise<Set<string>> {
  if (ids.length === 0) return new Set()
  const rows = await rest<{ id: string }[]>(env, `films_movies?select=id&id=in.(${ids.join(',')})`, { method: 'GET' }, meter)
  return new Set((rows ?? []).map((row) => row.id))
}

export type FillRow = { id: string; tmdb_id: number | null; title: string; country_code: string | null; metascore: number | null }

/** Un POST por tanda que solo toca country_code y metascore (title y tmdb_id van porque title es NOT NULL). */
export async function saveFillRows(env: FilmsEnv, rows: FillRow[], meter?: Meter): Promise<void> {
  if (rows.length === 0) return
  const body = rows.map((row) => ({
    id: row.id,
    tmdb_id: row.tmdb_id,
    title: row.title,
    country_code: row.country_code,
    metascore: row.metascore,
  }))
  await rest(
    env,
    'films_movies?on_conflict=id&columns=id,tmdb_id,title,country_code,metascore',
    {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify(body),
    },
    meter,
  )
}

function toNumber(value: number | string | null | undefined): number | null {
  if (value == null) return null
  const number = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(number) ? number : null
}

export async function saveSuggestions(
  env: FilmsEnv,
  date: string,
  incoming: { movie_id: string; reason: string }[],
  meter?: Meter,
): Promise<{ movie_id: string; position: number }[]> {
  if (incoming.length === 0) return []
  const existing = await rest<{ movie_id: string; position: number; reason: string }[]>(
    env,
    `films_daily_suggestions?select=movie_id,position,reason&date=eq.${date}`,
    { method: 'GET' },
    meter,
  )
  const plan = planSuggestions(existing, incoming).slice(0, 20)
  const previousReason = new Map(existing.map((row) => [row.movie_id, row.reason]))
  await rest(env, `films_daily_suggestions?date=eq.${date}`, {
    method: 'DELETE',
    headers: { Prefer: 'return=minimal' },
  }, meter)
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
    }, meter)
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
  catalog_synced_for?: string | null
}

export async function readCinemaBill(env: FilmsEnv, theaterId: string): Promise<CinemaBillRow | null> {
  const rows = await rest<CinemaBillRow[]>(
    env,
    `films_cinema_bill?theater_id=eq.${encodeURIComponent(theaterId)}&select=theater_id,theater_name,theater_slug,city,source_url,films,queue,seen,tmdb_cache,phase,fetched_at,catalog_synced_for`,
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
 * `path` no debe llevar order, limit ni offset. Cada página es un subrequest (y lo descuenta `meter`).
 */
export async function restAll<T>(env: FilmsEnv, path: string, meter?: Meter, pageSize = REST_PAGE_SIZE): Promise<T[]> {
  if (/[?&](order|limit|offset)=/.test(path)) throw new Error('restAll pone order, limit y offset por su cuenta.')
  const separator = path.includes('?') ? '&' : '?'
  const rows: T[] = []
  for (let offset = 0; ; offset += pageSize) {
    const page = await rest<T[] | undefined>(env, `${path}${separator}order=id&limit=${pageSize}&offset=${offset}`, { method: 'GET' }, meter)
    const items = Array.isArray(page) ? page : []
    rows.push(...items)
    if (items.length < pageSize) return rows
  }
}

/** Cuántas filas casan con `path`, con `Prefer: count=exact` y sin traer ninguna (limit=0). */
export async function restCount(env: FilmsEnv, path: string, meter?: Meter): Promise<number> {
  const separator = path.includes('?') ? '&' : '?'
  const { total } = await restWithCount<unknown[]>(env, `${path}${separator}limit=0`, meter)
  if (total == null) throw new Error('Supabase no devolvió el total (Content-Range).')
  return total
}

export async function rest<T = unknown>(env: FilmsEnv, path: string, init: RequestInit, meter?: Meter): Promise<T> {
  const response = await restResponse(env, path, init, meter)
  if (response.status === 204) return undefined as T
  const text = await response.text()
  if (!text) return undefined as T
  return JSON.parse(text) as T
}

/** GET con `Prefer: count=exact`: las filas pedidas y el total que casa con el filtro (cabecera Content-Range). */
export async function restWithCount<T extends unknown[]>(
  env: FilmsEnv,
  path: string,
  meter?: Meter,
): Promise<{ rows: T; total: number | null }> {
  const response = await restResponse(env, path, { method: 'GET', headers: { Prefer: 'count=exact' } }, meter)
  const text = await response.text()
  const rows = (text ? JSON.parse(text) : []) as T
  return { rows, total: parseContentRangeTotal(response.headers.get('Content-Range')) }
}

export function parseContentRangeTotal(header: string | null): number | null {
  const total = header?.split('/')[1]
  if (!total || total === '*') return null
  const number = Number(total)
  return Number.isInteger(number) && number >= 0 ? number : null
}

export class SupabaseError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.name = 'SupabaseError'
    this.status = status
  }
}

/** Cada llamada a Supabase cuenta como subrequest: con `meter`, se descuenta del presupuesto de la invocación. */
async function restResponse(env: FilmsEnv, path: string, init: RequestInit, meter?: Meter): Promise<Response> {
  const headers = new Headers(init.headers)
  headers.set('apikey', env.SUPABASE_SERVICE_ROLE_KEY)
  headers.set('Authorization', `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`)
  if (!headers.has('Content-Type') && init.body) headers.set('Content-Type', 'application/json')
  meter?.spend()
  const response = await fetch(`${env.SUPABASE_URL}/rest/v1/${path}`, { ...init, headers })
  if (!response.ok) {
    const detail = await response.text()
    throw new SupabaseError(response.status, `Supabase ${response.status}: ${detail.slice(0, 300)}`)
  }
  return response
}
