import { findMovieByTmdbId, rest, type FilmsEnv, type StoredMovie } from './db'
import { ingestMovies } from './ingest'
import { searchTmdbMovies, type TmdbSearchResult } from './tmdb-client'

const SEARCH_LIMIT = 10
const SEARCH_WINDOW_MS = 60 * 60 * 1000
const ADD_LIMIT = 5
const ADD_WINDOW_MS = 24 * 60 * 60 * 1000

export async function searchCatalogExternal(
  env: FilmsEnv & { TMDB_READ_TOKEN: string },
  userId: string,
  query: string,
): Promise<{ results: Array<TmdbSearchResult & { in_catalog: boolean; movie_id: string | null }>; remaining: number }> {
  const trimmed = query.trim()
  if (trimmed.length < 2) throw new RateLimitError('Escribe al menos dos letras.')
  await assertRate(env, userId, 'search', SEARCH_LIMIT, SEARCH_WINDOW_MS)
  const found = await searchTmdbMovies(env.TMDB_READ_TOKEN, trimmed)
  const ids = found.map((row) => row.tmdb_id)
  const existing =
    ids.length === 0
      ? []
      : await rest<{ id: string; tmdb_id: number }[]>(
          env,
          `films_movies?select=id,tmdb_id&tmdb_id=in.(${ids.join(',')})`,
          { method: 'GET' },
        )
  const byTmdb = new Map(existing.map((row) => [row.tmdb_id, row.id]))
  return {
    results: found.map((row) => ({
      ...row,
      in_catalog: byTmdb.has(row.tmdb_id),
      movie_id: byTmdb.get(row.tmdb_id) ?? null,
    })),
    remaining: await remaining(env, userId, 'search', SEARCH_LIMIT, SEARCH_WINDOW_MS),
  }
}

export async function addCatalogMovie(
  env: FilmsEnv & { TMDB_READ_TOKEN: string; OMDB_API_KEY?: string },
  userId: string,
  tmdbId: number,
): Promise<{ movie: StoredMovie; created: boolean }> {
  if (!Number.isInteger(tmdbId) || tmdbId <= 0) throw new RateLimitError('Identificador no válido.')
  const already = await findMovieByTmdbId(env, tmdbId)
  if (already) {
    // Añadirla a mano la saca del ciclo de cartelera: pasa a ser del catálogo y no se vuelve a ocultar.
    await promoteToCatalog(env, already.id)
    return { movie: already, created: false }
  }
  await assertRate(env, userId, 'add', ADD_LIMIT, ADD_WINDOW_MS)
  const results = await ingestMovies(env, { movies: [{ tmdb_id: tmdbId }] })
  const result = results[0]
  if (!result || result.status !== 'upserted' || !result.movie_id || result.tmdb_id == null) {
    throw new RateLimitError(result?.error ?? 'No se pudo añadir la película.')
  }
  return {
    movie: {
      id: result.movie_id,
      tmdb_id: result.tmdb_id,
      imdb_id: null,
      title: result.title ?? `TMDB ${tmdbId}`,
      year: null,
    },
    created: true,
  }
}

export class RateLimitError extends Error {}

async function promoteToCatalog(env: FilmsEnv, movieId: string): Promise<void> {
  await rest(env, `films_movies?id=eq.${movieId}&or=(catalog_source.eq.cinema,catalog_visible.is.false)`, {
    method: 'PATCH',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({ catalog_source: 'catalog', catalog_visible: true }),
  })
}

async function assertRate(
  env: FilmsEnv,
  userId: string,
  kind: 'search' | 'add',
  limit: number,
  windowMs: number,
): Promise<void> {
  const left = await remaining(env, userId, kind, limit, windowMs)
  if (left <= 0) {
    throw new RateLimitError(
      kind === 'search'
        ? 'Has buscado demasiado seguido. Prueba dentro de una hora.'
        : 'Has añadido el máximo de películas por hoy.',
    )
  }
  await rest(env, 'films_user_api_events', {
    method: 'POST',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({ user_id: userId, kind }),
  })
}

async function remaining(
  env: FilmsEnv,
  userId: string,
  kind: 'search' | 'add',
  limit: number,
  windowMs: number,
): Promise<number> {
  const since = new Date(Date.now() - windowMs).toISOString()
  const rows = await rest<{ id: string }[]>(
    env,
    `films_user_api_events?select=id&user_id=eq.${userId}&kind=eq.${kind}&created_at=gte.${since}`,
    { method: 'GET' },
  )
  return Math.max(0, limit - rows.length)
}
