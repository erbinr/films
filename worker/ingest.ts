import { listStaleMovies, saveSuggestions, upsertMovie, type FilmsEnv } from './db'
import { fetchOmdbScores } from './ratings'
import { loadMovieDraft, resolveTmdbId, TmdbError } from './tmdb-client'
import { mapPool, MAX_CONCURRENCY, type AvailabilityDraft, type IngestBody, type IngestMovieInput } from './tmdb'

export type MovieResult = {
  status: 'upserted' | 'error'
  input: IngestMovieInput
  tmdb_id: number | null
  movie_id: string | null
  title: string | null
  availability: Pick<AvailabilityDraft, 'provider' | 'type'>[]
  suggestion: { date: string; position: number } | null
  error: string | null
}

export async function ingestMovies(env: FilmsEnv & { TMDB_READ_TOKEN: string; OMDB_API_KEY?: string }, body: IngestBody): Promise<MovieResult[]> {
  const resolved = await mapPool(body.movies, MAX_CONCURRENCY, async (input) => {
    try {
      const tmdbId = await resolveTmdbId(env.TMDB_READ_TOKEN, input)
      const draft = await loadMovieDraft(env.TMDB_READ_TOKEN, tmdbId)
      if (!draft.imdb_id && input.imdb_id) draft.imdb_id = input.imdb_id
      let imdb = input.imdb_rating
      let rt = input.rt_score
      // OMDb siempre: además de IMDb/RT trae el Metascore, que nadie aporta al ingestar.
      const scores = await fetchOmdbScores(env.OMDB_API_KEY, draft)
      if (imdb == null) imdb = scores.imdb ?? undefined
      if (rt == null) rt = scores.rt ?? undefined
      if (!draft.imdb_id && scores.imdb_id) draft.imdb_id = scores.imdb_id
      const stored = await upsertMovie(env, draft, {
        imdb_rating: imdb,
        rt_score: rt,
        metascore: scores.metascore ?? undefined,
      })
      const date = input.suggestion_date ?? body.mark_as_suggestion_for
      return {
        ok: true as const,
        input,
        stored,
        draft,
        date: date ?? null,
        reason: input.reason?.trim() || (date ? 'Seleccionada para la sala.' : null),
      }
    } catch (error) {
      return {
        ok: false as const,
        input,
        error: error instanceof TmdbError || error instanceof Error ? error.message : 'Error desconocido.',
      }
    }
  })

  const byDate = new Map<string, { movie_id: string; reason: string }[]>()
  for (const item of resolved) {
    if (!item.ok || !item.date || !item.reason) continue
    const list = byDate.get(item.date) ?? []
    list.push({ movie_id: item.stored.id, reason: item.reason })
    byDate.set(item.date, list)
  }
  const positions = new Map<string, number>()
  for (const [date, incoming] of byDate) {
    const saved = await saveSuggestions(env, date, incoming)
    for (const row of saved) positions.set(`${date}:${row.movie_id}`, row.position)
  }

  return resolved.map((item) => {
    if (!item.ok) {
      return {
        status: 'error',
        input: item.input,
        tmdb_id: null,
        movie_id: null,
        title: null,
        availability: [],
        suggestion: null,
        error: item.error,
      }
    }
    const date = item.date
    const position = date ? positions.get(`${date}:${item.stored.id}`) : undefined
    return {
      status: 'upserted',
      input: item.input,
      tmdb_id: item.draft.tmdb_id,
      movie_id: item.stored.id,
      title: item.stored.title,
      availability: item.draft.availability.map((row) => ({ provider: row.provider, type: row.type })),
      suggestion: date && position ? { date, position } : null,
      error: null,
    }
  })
}

export async function refreshStale(
  env: FilmsEnv & { TMDB_READ_TOKEN: string; OMDB_API_KEY?: string },
  olderThanDays: number,
  limit?: number,
): Promise<MovieResult[]> {
  const stale = await listStaleMovies(env, olderThanDays, limit)
  const body: IngestBody = {
    movies: stale.map((movie) => ({
      title: movie.title,
      year: movie.year ?? undefined,
      tmdb_id: movie.tmdb_id ?? undefined,
      imdb_id: movie.imdb_id ?? undefined,
    })),
  }
  if (body.movies.length === 0) return []
  return ingestMovies(env, body)
}
