import {
  inFilter,
  listCatalogForRegion,
  listSyncedCountries,
  readRegionSync,
  rest,
  saveWatchProviders,
  upsertRegionSync,
  type FilmsEnv,
  type MovieRegionRow,
  type RegionSyncRow,
} from './db'
import { mapAllWatchRegions } from './tmdb'
import { loadWatchProviders } from './tmdb-client'

const FETCH_BATCH = 10

export function normalizeRegionCode(value: string | undefined | null): string | null {
  const code = value?.trim().toUpperCase()
  return code && /^[A-Z]{2}$/.test(code) && code !== 'XX' && code !== 'T1' ? code : null
}

export async function syncRegion(
  env: FilmsEnv & { TMDB_READ_TOKEN?: string },
  country: string,
): Promise<RegionSyncRow> {
  const code = normalizeRegionCode(country)
  if (!code) throw new Error('Código de país no válido.')
  const current = await readRegionSync(env, code)
  if (current?.status === 'pending' && current.checked_at && Date.now() - Date.parse(current.checked_at) < 20_000) {
    return current
  }
  const movies = await listCatalogForRegion(env)
  const missing = movies.filter((movie) => !movie.watch_providers)
  const cached = movies.filter((movie) => movie.watch_providers)
  const token = env.TMDB_READ_TOKEN
  const fetched: MovieRegionRow[] = []
  if (token && missing.length > 0) {
    const batch = missing.slice(0, FETCH_BATCH)
    const results = await Promise.all(
      batch.map(async (movie) => {
        try {
          const providers = await loadWatchProviders(token, movie.tmdb_id)
          return { ...movie, watch_providers: providers }
        } catch (error) {
          console.error(
            JSON.stringify({
              message: 'watch providers failed',
              tmdb_id: movie.tmdb_id,
              error: error instanceof Error ? error.message : 'unknown',
            }),
          )
          return null
        }
      }),
    )
    for (const row of results) {
      if (row) fetched.push(row)
    }
    await saveWatchProviders(
      env,
      fetched.map((row) => ({ id: row.id, watch_providers: row.watch_providers ?? {} })),
    )
  }
  const readyMovies = [...cached, ...fetched]
  await replaceCountryBatch(env, code, readyMovies)
  const done = cached.length + fetched.length
  const total = movies.length
  const pendingMissing = missing.length - fetched.length
  const row: RegionSyncRow = {
    country: code,
    status: pendingMissing > 0 ? 'pending' : 'ready',
    checked_at: new Date().toISOString(),
    movies_done: done,
    movies_total: total,
    error: pendingMissing > 0 && !token ? 'Falta el token de TMDB para completar la región.' : null,
  }
  if (row.error) row.status = 'error'
  await upsertRegionSync(env, row)
  return row
}

async function replaceCountryBatch(env: FilmsEnv, country: string, movies: MovieRegionRow[]): Promise<void> {
  if (movies.length === 0) return
  const ids = movies.map((movie) => movie.id)
  const existing = await rest<{ movie_id: string; provider: string; type: string }[]>(
    env,
    `films_availability?select=movie_id,provider,type&country=eq.${country}&movie_id=in.${inFilter(ids)}`,
    { method: 'GET' },
  )
  const tagged = movies.flatMap((movie) =>
    mapAllWatchRegions(movie.watch_providers ?? {}, [country]).map((row) => ({ ...row, movie_id: movie.id })),
  )
  const beforeKeys = new Set(existing.map((row) => `${row.movie_id}:${row.provider}:${row.type}`))
  const afterKeys = new Set(tagged.map((row) => `${row.movie_id}:${row.provider}:${row.type}`))
  const changes: Array<{ movie_id: string; country: string; provider: string; type: string; change: 'arrived' | 'left' }> =
    []
  for (const key of afterKeys) {
    if (beforeKeys.has(key)) continue
    const [movie_id, provider, type] = splitKey(key)
    changes.push({ movie_id, country, provider, type, change: 'arrived' })
  }
  for (const key of beforeKeys) {
    if (afterKeys.has(key)) continue
    const [movie_id, provider, type] = splitKey(key)
    changes.push({ movie_id, country, provider, type, change: 'left' })
  }
  await rest(env, `films_availability?country=eq.${country}&movie_id=in.${inFilter(ids)}`, {
    method: 'DELETE',
    headers: { Prefer: 'return=minimal' },
  })
  const checkedAt = new Date().toISOString()
  if (tagged.length > 0) {
    await chunked(tagged, 80, (slice) =>
      rest(env, 'films_availability?on_conflict=movie_id,provider,type,country', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify(
          slice.map((row) => ({
            movie_id: row.movie_id,
            provider: row.provider,
            type: row.type,
            price_eur: row.price_eur,
            url: row.url,
            country: row.country,
            checked_at: checkedAt,
          })),
        ),
      }),
    )
  }
  if (changes.length > 0) {
    await chunked(changes, 80, (slice) =>
      rest(env, 'films_availability_changes', {
        method: 'POST',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify(slice),
      }),
    )
  }
  const names = new Map<string, string>()
  for (const row of tagged) {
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

function splitKey(key: string): [string, string, string] {
  const first = key.indexOf(':')
  const second = key.indexOf(':', first + 1)
  return [key.slice(0, first), key.slice(first + 1, second), key.slice(second + 1)]
}

async function chunked<T>(items: T[], size: number, write: (slice: T[]) => Promise<unknown>): Promise<void> {
  for (let index = 0; index < items.length; index += size) {
    await write(items.slice(index, index + size))
  }
}

export async function currentRegionStatus(env: FilmsEnv, country: string): Promise<RegionSyncRow | null> {
  return readRegionSync(env, country)
}

export { listSyncedCountries }
