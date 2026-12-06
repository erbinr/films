import { countCastCoverage, listMoviesMissingCast, saveMainCast, type FilmsEnv } from './db'
import { mapPool, MAX_CONCURRENCY, pickMainCast, type TmdbCastCredit } from './tmdb'
import { tmdbFetch, TmdbError } from './tmdb-client'

export const CAST_BACKFILL_BATCH = 12

export type CastBackfillResult = {
  filled: number
  failed: number
  remaining: number
  total: number
  with_cast: number
  errors: Array<{ tmdb_id: number; title: string; error: string }>
}

export async function backfillMainCast(
  env: FilmsEnv & { TMDB_READ_TOKEN: string },
  limit = CAST_BACKFILL_BATCH,
): Promise<CastBackfillResult> {
  const missing = await listMoviesMissingCast(env, limit)
  const errors: CastBackfillResult['errors'] = []
  let filled = 0
  let failed = 0

  const results = await mapPool(missing, MAX_CONCURRENCY, async (movie) => {
    try {
      const payload = (await tmdbFetch(
        `/movie/${movie.tmdb_id}/credits?language=es-ES`,
        env.TMDB_READ_TOKEN,
      )) as { cast?: TmdbCastCredit[] }
      await saveMainCast(env, movie.id, pickMainCast(payload.cast))
      return { ok: true as const }
    } catch (error) {
      const message = error instanceof TmdbError || error instanceof Error ? error.message : 'Error desconocido.'
      return { ok: false as const, tmdb_id: movie.tmdb_id, title: movie.title, error: message }
    }
  })

  for (const item of results) {
    if (item.ok) {
      filled += 1
    } else {
      failed += 1
      errors.push({ tmdb_id: item.tmdb_id, title: item.title, error: item.error })
    }
  }

  const coverage = await countCastCoverage(env)
  return {
    filled,
    failed,
    remaining: coverage.missing,
    total: coverage.total,
    with_cast: coverage.with_cast,
    errors,
  }
}
