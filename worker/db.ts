import { planSuggestions, type AvailabilityDraft } from './tmdb'
import type { MovieDraft } from './tmdb-client'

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
  genres: string[]
  runtime: number | null
  overview: string | null
  poster_url: string | null
  backdrop_url: string | null
  trailer_url: string | null
  tmdb_vote_average: number | null
  director: string | null
  imdb_rating?: number
  rt_score?: number
}

export async function upsertMovie(
  env: FilmsEnv,
  draft: MovieDraft,
  ratings: { imdb_rating?: number; rt_score?: number },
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
    genres: draft.genres,
    runtime: draft.runtime,
    overview: draft.overview,
    poster_url: draft.poster_url,
    backdrop_url: draft.backdrop_url,
    trailer_url: draft.trailer_url,
    tmdb_vote_average: draft.tmdb_vote_average,
    director: draft.director,
  }
  if (ratings.imdb_rating != null) row.imdb_rating = ratings.imdb_rating
  if (ratings.rt_score != null) row.rt_score = ratings.rt_score
  const rows = await rest<StoredMovie[]>(env, 'films_movies?on_conflict=tmdb_id', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
    body: JSON.stringify(row),
  })
  const movie = rows[0]
  if (!movie) throw new Error('Supabase no devolvió la película.')
  await replaceAvailability(env, movie.id, draft.availability)
  return movie
}

async function replaceAvailability(env: FilmsEnv, movieId: string, rows: AvailabilityDraft[]): Promise<void> {
  await rest(env, `films_availability?movie_id=eq.${movieId}&country=eq.PT`, {
    method: 'DELETE',
    headers: { Prefer: 'return=minimal' },
  })
  if (rows.length === 0) return
  const checkedAt = new Date().toISOString()
  await rest(env, 'films_availability', {
    method: 'POST',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify(
      rows.map((row) => ({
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
): Promise<
  Map<number, { imdb_id: string | null; imdb_rating: number | null; rt_score: number | null; overview: string | null; genres: string[] }>
> {
  const found = new Map<
    number,
    { imdb_id: string | null; imdb_rating: number | null; rt_score: number | null; overview: string | null; genres: string[] }
  >()
  const rows = await rest<
    Array<{
      tmdb_id: number | null
      imdb_id: string | null
      imdb_rating: number | string | null
      rt_score: number | string | null
      overview: string | null
      genres: string[] | null
    }>
  >(
    env,
    'films_movies?select=tmdb_id,imdb_id,imdb_rating,rt_score,overview,genres&tmdb_id=not.is.null&limit=500',
    { method: 'GET' },
  )
  for (const row of rows) {
    if (typeof row.tmdb_id !== 'number') continue
    const imdb = typeof row.imdb_rating === 'number' ? row.imdb_rating : row.imdb_rating == null ? null : Number(row.imdb_rating)
    const rt = typeof row.rt_score === 'number' ? row.rt_score : row.rt_score == null ? null : Number(row.rt_score)
    found.set(row.tmdb_id, {
      imdb_id: typeof row.imdb_id === 'string' ? row.imdb_id : null,
      imdb_rating: imdb != null && Number.isFinite(imdb) ? imdb : null,
      rt_score: rt != null && Number.isFinite(rt) ? rt : null,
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

async function rest<T = unknown>(env: FilmsEnv, path: string, init: RequestInit): Promise<T> {
  const headers = new Headers(init.headers)
  headers.set('apikey', env.SUPABASE_SERVICE_ROLE_KEY)
  headers.set('Authorization', `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`)
  if (!headers.has('Content-Type') && init.body) headers.set('Content-Type', 'application/json')
  const response = await fetch(`${env.SUPABASE_URL}/rest/v1/${path}`, { ...init, headers })
  if (!response.ok) {
    const detail = await response.text()
    throw new Error(`Supabase ${response.status}: ${detail.slice(0, 300)}`)
  }
  if (response.status === 204) return undefined as T
  const text = await response.text()
  if (!text) return undefined as T
  return JSON.parse(text) as T
}
