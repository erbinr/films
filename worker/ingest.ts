import { Budget, BudgetExhaustedError, delay, RateLimitedError, type Meter, type Reservation } from './budget'
import {
  existingMovieIds,
  listFillCandidates,
  listStaleMovies,
  listSyncedCountries,
  movieRow,
  saveFillRows,
  saveSuggestions,
  syncAvailability,
  touchMovies,
  upsertMovies,
  type FillRow,
  type FilmsEnv,
  type MovieUpsertFailure,
  type MovieWrite,
  type StaleMovie,
  type StoredMovie,
} from './db'
import { fetchOmdbScores } from './ratings'
import { loadCountryCode, loadMovieDraft, resolveTmdbId, TmdbError, type DraftMode, type MovieDraft } from './tmdb-client'
import { mapAllWatchRegions, type AvailabilityDraft, type IngestBody, type IngestMovieInput } from './tmdb'

type IngestEnv = FilmsEnv & { TMDB_READ_TOKEN: string; OMDB_API_KEY?: string }

/** Películas por pasada del refresco si no se pide otra cosa. */
export const REFRESH_DEFAULT_LIMIT = 15
export const REFRESH_MAX_LIMIT = 40
/** 18: 3 llamadas fijas (lectura, comprobación de ids, POST) + 2 por película + 2 del cerrojo ≈ 41. */
export const FILL_DEFAULT_LIMIT = 18
/** Peticiones de películas a la vez. */
export const REFRESH_CONCURRENCY = 2
/** Pausa antes de empezar cada película (salvo la primera de cada hilo), para no provocar 429 en TMDB. */
export const REQUEST_GAP_MS = 250
/** Llamadas por película: TMDB (ficha con todo en append) + OMDb. Sin tmdb_id, una más para buscarla. */
export const PER_MOVIE_CALLS = 2
/** Escrituras de una tanda: películas, lectura y upsert de disponibilidad, borrado de lo que se fue, cambios y nombres. */
export const BATCH_WRITE_CALLS = 6
/** Guardar sugerencias de un día: lectura, borrado e inserción. */
const SUGGESTION_CALLS = 3

export type MovieResult = {
  /** skipped: no se llegó a procesar (sin presupuesto o pasada cortada por límite de TMDB/OMDb). */
  status: 'upserted' | 'error' | 'skipped'
  input: IngestMovieInput
  tmdb_id: number | null
  movie_id: string | null
  title: string | null
  availability: Pick<AvailabilityDraft, 'provider' | 'type'>[]
  suggestion: { date: string; position: number } | null
  error: string | null
}

export type RunOptions = {
  budget?: Budget
  concurrency?: number
  gapMs?: number
  sleep?: (ms: number) => Promise<void>
}

/** permanent: fallo que no se arregla reintentando (TMDB 404: la ficha ya no existe allí). */
type Outcome<R> =
  | { kind: 'done'; value: R }
  | { kind: 'error'; error: string; permanent: boolean }
  | { kind: 'skipped'; error: string }

/**
 * Recorre `items` con concurrencia limitada sin pasarse del presupuesto: antes de empezar cada uno reserva
 * sus llamadas; si no caben, o si un servicio limita, deja de empezar más y marca la pasada como cortada.
 */
export async function runWithinBudget<T, R>(
  items: T[],
  budget: Budget,
  callsFor: (item: T) => number,
  fn: (item: T, meter: Meter) => Promise<R>,
  options: RunOptions = {},
): Promise<{ outcomes: Outcome<R>[]; rateLimited: boolean; budgetCut: boolean }> {
  const concurrency = Math.max(1, options.concurrency ?? REFRESH_CONCURRENCY)
  const gap = options.gapMs ?? REQUEST_GAP_MS
  const sleep = options.sleep ?? delay
  const outcomes: Outcome<R>[] = items.map(() => ({ kind: 'skipped', error: 'Sin presupuesto en esta pasada.' }))
  let cursor = 0
  // stopped: no empezar más. halted: un servicio limitó, ni siquiera lo ya reservado sigue.
  let stopped = false
  let halted = false
  let rateLimited = false
  let budgetCut = false
  const worker = async () => {
    let first = true
    while (!stopped && !halted && cursor < items.length) {
      const index = cursor
      const item = items[index] as T
      const reservation: Reservation | null = budget.reserve(callsFor(item))
      if (!reservation) {
        stopped = true
        budgetCut = true
        return
      }
      cursor += 1
      try {
        if (!first && gap > 0) await sleep(gap)
        first = false
        if (halted) continue
        outcomes[index] = { kind: 'done', value: await fn(item, reservation) }
      } catch (error) {
        if (error instanceof RateLimitedError || error instanceof BudgetExhaustedError) {
          stopped = true
          if (error instanceof RateLimitedError) halted = true
          if (error instanceof RateLimitedError) rateLimited = true
          else budgetCut = true
          outcomes[index] = { kind: 'skipped', error: error.message }
        } else {
          outcomes[index] = { kind: 'error', error: errorMessage(error), permanent: isPermanent(error) }
        }
      } finally {
        reservation.release()
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker))
  return { outcomes, rateLimited, budgetCut }
}

type Loaded = { draft: MovieDraft; imdb: number | null; rt: number | null; metascore: number | null }

async function loadOne(
  env: IngestEnv,
  input: IngestMovieInput,
  mode: DraftMode,
  meter: Meter,
): Promise<Loaded> {
  const tmdbId = await resolveTmdbId(env.TMDB_READ_TOKEN, input, meter)
  const draft = await loadMovieDraft(env.TMDB_READ_TOKEN, tmdbId, { mode, meter })
  if (!draft.imdb_id && input.imdb_id) draft.imdb_id = input.imdb_id
  // OMDb siempre: además de IMDb/RT trae el Metascore, que nadie aporta al ingestar.
  const scores = await fetchOmdbScores(env.OMDB_API_KEY, draft, meter)
  if (!draft.imdb_id && scores.imdb_id) draft.imdb_id = scores.imdb_id
  return {
    draft,
    imdb: input.imdb_rating ?? scores.imdb,
    rt: input.rt_score ?? scores.rt,
    metascore: scores.metascore,
  }
}

const callsForInput = (input: IngestMovieInput) => PER_MOVIE_CALLS + (input.tmdb_id != null ? 0 : 1)

type BatchSaved = { stored: Map<number, StoredMovie>; failed: Map<number, MovieUpsertFailure> }

/**
 * Guarda la tanda: un upsert de películas y la disponibilidad de todas a la vez.
 * Si el lote de películas se rechaza por datos, se repite fila a fila con lo que quede de presupuesto
 * (sin tocar las llamadas apartadas para la disponibilidad).
 */
async function saveBatch(
  env: IngestEnv,
  loaded: Array<{ row: MovieWrite; draft: MovieDraft }>,
  countries: string[],
  writes: Meter,
  budget: Budget,
): Promise<BatchSaved> {
  const saved: BatchSaved = { stored: new Map(), failed: new Map() }
  if (loaded.length === 0) return saved
  const rowMeter: Meter = { spend: () => budget.spendHard() }
  const result = await upsertMovies(env, loaded.map((item) => item.row), writes, rowMeter)
  for (const movie of result.stored) if (movie.tmdb_id != null) saved.stored.set(movie.tmdb_id, movie)
  for (const failure of result.failed) saved.failed.set(failure.tmdb_id, failure)
  const items = loaded.flatMap(({ draft }) => {
    const movie = saved.stored.get(draft.tmdb_id)
    return movie ? [{ movie_id: movie.id, rows: mapAllWatchRegions(draft.watch_providers, countries) }] : []
  })
  await syncAvailability(env, items, countries, writes)
  return saved
}

/** Resultado de una película que no llegó a guardarse. */
function unsavedStatus(outcome: Outcome<Loaded>, failure: MovieUpsertFailure | undefined): { status: 'error' | 'skipped'; error: string } {
  if (outcome.kind === 'skipped') return { status: 'skipped', error: outcome.error }
  if (outcome.kind === 'error') return { status: 'error', error: outcome.permanent ? `${outcome.error} (pasa al final de la cola)` : outcome.error }
  if (failure) return { status: failure.skipped ? 'skipped' : 'error', error: failure.skipped ? failure.error : `${failure.error} (pasa al final de la cola)` }
  return { status: 'error', error: 'Supabase no devolvió la película.' }
}

export async function ingestMovies(env: IngestEnv, body: IngestBody, options: RunOptions = {}): Promise<MovieResult[]> {
  const budget = options.budget ?? new Budget()
  const dates = new Set(body.movies.map((input) => input.suggestion_date ?? body.mark_as_suggestion_for).filter(Boolean))
  const writes = budget.reserve(1 + BATCH_WRITE_CALLS + dates.size * SUGGESTION_CALLS, { hard: true })
  if (!writes) throw new BudgetExhaustedError()
  try {
    const countries = await listSyncedCountries(env, writes)
    const run = await runWithinBudget(
      body.movies,
      budget,
      callsForInput,
      (input, meter) => loadOne(env, input, 'ingest', meter),
      options,
    )
    const loaded = run.outcomes.flatMap((outcome) =>
      outcome.kind === 'done'
        ? [
            {
              draft: outcome.value.draft,
              // Las notas que no llegan no se escriben: un ingest no borra las que ya hay.
              row: movieRow(outcome.value.draft, {
                imdb_rating: outcome.value.imdb ?? undefined,
                rt_score: outcome.value.rt ?? undefined,
                metascore: outcome.value.metascore ?? undefined,
              }),
            },
          ]
        : [],
    )
    const saved = await saveBatch(env, loaded, countries, writes, budget)
    const stored = saved.stored

    const byDate = new Map<string, { movie_id: string; reason: string }[]>()
    const meta = body.movies.map((input, index) => {
      const outcome = run.outcomes[index]
      const movie = outcome?.kind === 'done' ? stored.get(outcome.value.draft.tmdb_id) : undefined
      const date = input.suggestion_date ?? body.mark_as_suggestion_for ?? null
      const reason = input.reason?.trim() || (date ? 'Seleccionada para la sala.' : null)
      if (movie && date && reason) {
        const list = byDate.get(date) ?? []
        list.push({ movie_id: movie.id, reason })
        byDate.set(date, list)
      }
      return { movie, date }
    })
    const positions = new Map<string, number>()
    for (const [date, incoming] of byDate) {
      const saved = await saveSuggestions(env, date, incoming, writes)
      for (const row of saved) positions.set(`${date}:${row.movie_id}`, row.position)
    }

    return body.movies.map((input, index): MovieResult => {
      const outcome = run.outcomes[index] as Outcome<Loaded>
      const { movie, date } = meta[index] as { movie: StoredMovie | undefined; date: string | null }
      if (outcome.kind !== 'done' || !movie) {
        const failure = outcome.kind === 'done' ? saved.failed.get(outcome.value.draft.tmdb_id) : undefined
        const unsaved = unsavedStatus(outcome, failure)
        return {
          status: unsaved.status,
          input,
          tmdb_id: outcome.kind === 'done' ? outcome.value.draft.tmdb_id : null,
          movie_id: null,
          title: null,
          availability: [],
          suggestion: null,
          error: outcome.kind === 'done' && failure ? failure.error : unsaved.error,
        }
      }
      const position = date ? positions.get(`${date}:${movie.id}`) : undefined
      return {
        status: 'upserted',
        input,
        tmdb_id: outcome.value.draft.tmdb_id,
        movie_id: movie.id,
        title: movie.title,
        availability: outcome.value.draft.availability.map((row) => ({ provider: row.provider, type: row.type })),
        suggestion: date && position ? { date, position } : null,
        error: null,
      }
    })
  } finally {
    writes.release()
  }
}

export type RefreshSummary = {
  processed: number
  failed: number
  /** Fichas viejas que siguen en cola tras esta pasada. Si es > 0, hay que volver a llamar. */
  remaining: number
  /** Fichas que dieron 404 y se mandaron al final de la cola (updated_at = ahora). */
  requeued?: number
  /** Subrequests gastadas por esta pasada. */
  subrequests: number
  /** TMDB u OMDb limitaron (429/5xx tras el único reintento o con espera > 5 s) y la pasada se cortó. */
  rate_limited: boolean
  /** Quedaron películas sin hacer porque no cabían en el presupuesto de subrequests. */
  budget_exhausted: boolean
  results: MovieResult[]
}

/** Columnas que el refresco reescribe con lo guardado si TMDB/OMDb no traen nada: así todas las filas tienen las mismas claves y va en un solo POST. */
export function refreshRow(stale: StaleMovie, loaded: Loaded): MovieWrite {
  const { draft } = loaded
  const row = movieRow(draft, {
    imdb_rating: loaded.imdb ?? stale.imdb_rating,
    rt_score: loaded.rt ?? stale.rt_score,
    metascore: loaded.metascore ?? stale.metascore,
  })
  row.imdb_id = draft.imdb_id ?? stale.imdb_id
  row.title_es = draft.title_es ?? stale.title_es
  row.title_pt = draft.title_pt ?? stale.title_pt
  row.title_en = draft.title_en ?? stale.title_en
  return row
}

/**
 * Refresca las fichas más viejas sin pasar de ~42 subrequests: 1 lectura con recuento, 1 de países,
 * 2 llamadas por película (TMDB + OMDb) y las escrituras de la tanda.
 */
export async function refreshStale(
  env: IngestEnv,
  olderThanDays: number,
  limit = REFRESH_DEFAULT_LIMIT,
  options: RunOptions = {},
): Promise<RefreshSummary> {
  const budget = options.budget ?? new Budget()
  const startUsed = budget.used
  const { movies, total } = await listStaleMovies(env, olderThanDays, limit, budget)
  if (movies.length === 0) {
    return { processed: 0, failed: 0, remaining: total, subrequests: budget.used - startUsed, rate_limited: false, budget_exhausted: false, results: [] }
  }
  // El PATCH de las fichas con 404 (raro) no se aparta: la reserva es hard y puede pasar del objetivo, nunca de 50.
  const writes = budget.reserve(1 + BATCH_WRITE_CALLS, { hard: true })
  if (!writes) {
    return { processed: 0, failed: 0, remaining: total, subrequests: budget.used - startUsed, rate_limited: false, budget_exhausted: true, results: [] }
  }
  try {
    const countries = await listSyncedCountries(env, writes)
    const inputs = movies.map((movie) => toInput(movie))
    // Sin original_language la ficha es antigua y le faltan los title_*: esa sí pide traducciones.
    const run = await runWithinBudget(
      movies,
      budget,
      (movie) => callsForInput(toInput(movie)),
      (movie, meter) => loadOne(env, toInput(movie), movie.original_language ? 'refresh' : 'ingest', meter),
      options,
    )
    const loaded = run.outcomes.flatMap((outcome, index) =>
      outcome.kind === 'done' ? [{ draft: outcome.value.draft, row: refreshRow(movies[index] as StaleMovie, outcome.value) }] : [],
    )
    const saved = await saveBatch(env, loaded, countries, writes, budget)
    const stored = saved.stored
    // Al final de la cola: 404 de TMDB y fichas que Supabase rechaza por datos (repetirlas no las arregla).
    const requeue = run.outcomes.flatMap((outcome, index) => {
      const id = (movies[index] as StaleMovie).id
      if (outcome.kind === 'error' && outcome.permanent) return [id]
      if (outcome.kind === 'done' && saved.failed.get(outcome.value.draft.tmdb_id)?.skipped === false) return [id]
      return []
    })
    await touchMovies(env, requeue, writes)
    const results = movies.map((movie, index): MovieResult => {
      const outcome = run.outcomes[index] as Outcome<Loaded>
      const input = inputs[index] as IngestMovieInput
      const savedMovie = outcome.kind === 'done' ? stored.get(outcome.value.draft.tmdb_id) : undefined
      if (outcome.kind !== 'done' || !savedMovie) {
        const unsaved = unsavedStatus(outcome, outcome.kind === 'done' ? saved.failed.get(outcome.value.draft.tmdb_id) : undefined)
        return {
          status: unsaved.status,
          input,
          tmdb_id: movie.tmdb_id,
          movie_id: movie.id,
          title: movie.title,
          availability: [],
          suggestion: null,
          error: unsaved.error,
        }
      }
      return {
        status: 'upserted',
        input,
        tmdb_id: savedMovie.tmdb_id,
        movie_id: savedMovie.id,
        title: savedMovie.title,
        availability: outcome.value.draft.availability.map((row) => ({ provider: row.provider, type: row.type })),
        suggestion: null,
        error: null,
      }
    })
    const processed = results.filter((item) => item.status === 'upserted').length
    return {
      processed,
      failed: results.filter((item) => item.status === 'error').length,
      remaining: Math.max(0, total - processed - requeue.length),
      requeued: requeue.length,
      subrequests: budget.used - startUsed,
      rate_limited: run.rateLimited,
      budget_exhausted: run.budgetCut || [...saved.failed.values()].some((failure) => failure.skipped),
      results,
    }
  } finally {
    writes.release()
  }
}

function toInput(movie: StaleMovie): IngestMovieInput {
  return {
    title: movie.title,
    year: movie.year ?? undefined,
    tmdb_id: movie.tmdb_id ?? undefined,
    imdb_id: movie.imdb_id ?? undefined,
  }
}

export type FillSummary = {
  fill: 'country_metascore'
  processed: number
  country_filled: number
  metascore_filled: number
  failed: number
  remaining: number
  /** Cursor para la siguiente llamada (`after`): las fichas que no se pueden completar no se repiten. */
  next_after: string | null
  subrequests: number
  rate_limited: boolean
  budget_exhausted: boolean
}

/**
 * Modo relleno: completa país (TMDB /movie/{id} sin append) y Metascore (OMDb por imdb_id) solo donde faltan.
 * Un POST por tanda que toca únicamente country_code y metascore.
 */
export async function fillCountryMetascore(
  env: IngestEnv,
  limit = FILL_DEFAULT_LIMIT,
  after: string | null = null,
  options: RunOptions = {},
): Promise<FillSummary> {
  const budget = options.budget ?? new Budget()
  const startUsed = budget.used
  const { movies, total } = await listFillCandidates(env, limit, after, budget)
  const empty: FillSummary = {
    fill: 'country_metascore',
    processed: 0,
    country_filled: 0,
    metascore_filled: 0,
    failed: 0,
    remaining: total,
    next_after: after,
    subrequests: 0,
    rate_limited: false,
    budget_exhausted: false,
  }
  if (movies.length === 0) return { ...empty, subrequests: budget.used - startUsed }
  // Comprobación de que los ids siguen existiendo + el POST.
  const writes = budget.reserve(2, { hard: true })
  if (!writes) return { ...empty, subrequests: budget.used - startUsed, budget_exhausted: true }
  const needsCountry = (movie: (typeof movies)[number]) => movie.country_code == null && movie.tmdb_id != null
  const needsMeta = (movie: (typeof movies)[number]) => movie.metascore == null && Boolean(movie.imdb_id) && Boolean(env.OMDB_API_KEY)
  try {
    const run = await runWithinBudget(
      movies,
      budget,
      (movie) => (needsCountry(movie) ? 1 : 0) + (needsMeta(movie) ? 1 : 0),
      async (movie, meter): Promise<FillRow> => {
        const country = needsCountry(movie) ? await loadCountryCode(env.TMDB_READ_TOKEN, movie.tmdb_id as number, meter) : movie.country_code
        const metascore = needsMeta(movie)
          ? (await fetchOmdbScores(env.OMDB_API_KEY, { imdb_id: movie.imdb_id, title: movie.title, original_title: null, year: null }, meter))
              .metascore
          : movie.metascore
        return { id: movie.id, tmdb_id: movie.tmdb_id, title: movie.title, country_code: country ?? movie.country_code, metascore: metascore ?? movie.metascore }
      },
      options,
    )
    const rows: FillRow[] = []
    let countryFilled = 0
    let metaFilled = 0
    run.outcomes.forEach((outcome, index) => {
      if (outcome.kind !== 'done') return
      const before = movies[index] as (typeof movies)[number]
      const gotCountry = before.country_code == null && outcome.value.country_code != null
      const gotMeta = before.metascore == null && outcome.value.metascore != null
      if (gotCountry) countryFilled += 1
      if (gotMeta) metaFilled += 1
      if (gotCountry || gotMeta) rows.push(outcome.value)
    })
    // El upsert por id crearía la fila si se hubiera borrado entre la lectura y la escritura: solo van ids que existen.
    const alive = rows.length > 0 ? await existingMovieIds(env, rows.map((row) => row.id), writes) : new Set<string>()
    await saveFillRows(env, rows.filter((row) => alive.has(row.id)), writes)
    // El cursor avanza por el tramo inicial terminado (bien o con error): lo cortado se repite en la siguiente llamada.
    let prefix = 0
    while (prefix < movies.length && run.outcomes[prefix]?.kind !== 'skipped') prefix += 1
    return {
      fill: 'country_metascore',
      processed: prefix,
      country_filled: countryFilled,
      metascore_filled: metaFilled,
      failed: run.outcomes.filter((outcome) => outcome.kind === 'error').length,
      remaining: Math.max(0, total - prefix),
      next_after: prefix > 0 ? (movies[prefix - 1]?.id ?? after) : after,
      subrequests: budget.used - startUsed,
      rate_limited: run.rateLimited,
      budget_exhausted: run.budgetCut,
    }
  } finally {
    writes.release()
  }
}

/**
 * Solo un 404 de TMDB cuenta como permanente. Un 401/403 (token mal) u otro error no: si no, un fallo de
 * configuración daría por refrescado todo el catálogo.
 */
export function isPermanent(error: unknown): boolean {
  return error instanceof TmdbError && error.status === 404
}

function errorMessage(error: unknown): string {
  return error instanceof TmdbError || error instanceof Error ? error.message : 'Error desconocido.'
}
