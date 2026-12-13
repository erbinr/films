import { describe, expect, it } from 'vitest'
import {
  Budget,
  SUBREQUEST_BUDGET,
  advanceSync,
  cacheKey,
  emptySync,
  needsCatalogSync,
  needsRatings,
  needsSynopsis,
  progressOf,
  type StoredMovie,
  type SyncIO,
  type SyncState,
} from './cinema-sync'
import type { NosListing } from './nos'

const NOW = new Date('2026-11-14T12:00:00Z')

function listing(index: number): NosListing {
  return {
    nosId: `nos-${index}`,
    aggregateId: `agg-${index}`,
    title: `Filme ${index}`,
    originalTitle: `Film ${index}`,
    detailPath: `/filmes/film-${index}.html`,
    posterUrl: `https://cdn.nos.pt/${index}.jpg`,
    genre: 'Drama',
    year: 2026,
    synopsis: null,
  }
}

function movie(index: number): StoredMovie {
  return {
    tmdb_id: 1000 + index,
    title: `Film ${index}`,
    original_title: `Film ${index}`,
    original_language: 'en',
    title_es: null,
    title_pt: `Filme ${index}`,
    title_en: `Film ${index}`,
    year: 2026,
    genres: ['Drama'],
    poster_url: `https://image.tmdb.org/${index}.jpg`,
    trailer_url: null,
    tmdb_vote_average: 7,
    director: null,
    imdb_id: null,
    imdb_rating: 7,
    rt_score: 80,
    country_code: 'US',
    country_name: 'Estados Unidos',
    ratings_source: 'catalog',
    ratings_checked_at: null,
    ratings_revision: 3,
    overview: 'Ya está.',
    synopsis_source: 'tmdb-es',
  }
}

function ioFor(budget: Budget, listings: NosListing[], enrichCost: number): SyncIO {
  return {
    async list() {
      if (!budget.charge()) throw new Error('presupuesto')
      return listings.map((item) => ({ ...item }))
    },
    async sessions() {
      if (!budget.charge()) throw new Error('presupuesto')
      return [{ date: '2026-11-14', time: '18:00', version: 'VO', format: '2D', room: 'Sala 1' }]
    },
    async enrich(item) {
      for (let step = 0; step < enrichCost; step += 1) {
        if (!budget.charge()) throw new Error('presupuesto')
      }
      const index = Number(item.nosId.replace('nos-', ''))
      return movie(index)
    },
    async ratings(movie) {
      return movie
    },
    async synopsis(movie) {
      return movie
    },
    async catalog() {
      if (!budget.charge()) throw new Error('presupuesto')
    },
    async save() {
      if (!budget.charge()) throw new Error('presupuesto')
    },
  }
}

async function runUntilFresh(listings: NosListing[], enrichCost: number, seed?: SyncState) {
  let state = seed ?? emptySync()
  let invocations = 0
  let maxUsed = 0
  while (invocations < 20 && !progressOf(state, 0, NOW.getTime()).fresh) {
    invocations += 1
    const budget = new Budget()
    if (!budget.charge()) break
    state = await advanceSync(state, ioFor(budget, listings, enrichCost), budget, NOW)
    maxUsed = Math.max(maxUsed, budget.used)
  }
  return { state, invocations, maxUsed }
}

describe('advanceSync', () => {
  it('no llama a NOS ni a TMDB cuando el cartel está fresco', async () => {
    const state: SyncState = { ...emptySync(), phase: 'ready', fetched_at: NOW.toISOString(), films: [] }
    let calls = 0
    const budget = new Budget()
    const next = await advanceSync(
      state,
      {
        async list() {
          calls += 1
          return []
        },
        async sessions() {
          calls += 1
          return []
        },
        async enrich() {
          calls += 1
          return null
        },
        async ratings(movie) {
          return movie
        },
        async synopsis(movie) {
          calls += 1
          return movie
        },
        async catalog() {
          calls += 1
        },
        async save() {
          calls += 1
        },
      },
      budget,
      NOW,
    )
    expect(calls).toBe(0)
    expect(progressOf(next, 0, NOW.getTime())).toMatchObject({ pending: 0, fresh: true })
  })

  it('guarda sesiones antes de pedir TMDB y reanuda en la siguiente invocación', async () => {
    const listings = [0, 1, 2].map(listing)
    const budget = new Budget(8)
    budget.charge()
    const first = await advanceSync(emptySync(), ioFor(budget, listings, 4), budget, NOW)
    expect(first.phase === 'sessions' || first.films.length > 0).toBe(true)
    expect(first.films.length).toBeGreaterThan(0)
    expect(first.films.every((film) => film.movie == null || film.tmdb_checked)).toBe(true)
    expect(budget.used).toBeLessThanOrEqual(8)
    const progress = progressOf(first, budget.used, NOW.getTime())
    expect(progress.pending).toBeGreaterThan(0)
    expect(progress.done).toBeGreaterThan(0)
  })

  it('cuenta las invocaciones de un cartel de 20 películas', async () => {
    const listings = Array.from({ length: 20 }, (_, index) => listing(index))
    const cold = await runUntilFresh(listings, 4)
    expect(cold.maxUsed).toBeLessThanOrEqual(SUBREQUEST_BUDGET)
    expect(cold.state.phase).toBe('ready')
    expect(cold.state.films).toHaveLength(20)
    expect(cold.state.films.every((film) => film.tmdb_checked && film.movie)).toBe(true)

    const warmSeed: SyncState = {
      ...emptySync(),
      cache: Object.fromEntries(listings.map((item, index) => [cacheKey(item), { movie: movie(index), at: NOW.toISOString() }])),
    }
    const warm = await runUntilFresh(listings, 4, warmSeed)
    expect(warm.maxUsed).toBeLessThanOrEqual(SUBREQUEST_BUDGET)
    expect(cold.invocations).toBe(5)
    expect(warm.invocations).toBe(2)
    expect(warm.state.films).toHaveLength(20)
    expect(warm.state.films.every((film) => film.tmdb_checked)).toBe(true)
  })

  it('rellena la sinopsis de una ficha ya cacheada sin volver a pedir el cartel', async () => {
    const filmMovie = movie(1)
    filmMovie.synopsis_source = null
    filmMovie.overview = null
    const state: SyncState = {
      ...emptySync(),
      phase: 'ready',
      fetched_at: NOW.toISOString(),
      films: [
        {
          nos_id: 'nos-1',
          nos_title: 'Filme 1',
          nos_original_title: 'Film 1',
          nos_url: 'https://www.cinemas.nos.pt/filmes/film-1.html?cinema=ForumMadeira',
          nos_poster_url: null,
          nos_genre: 'Drama',
          nos_synopsis: 'Texto NOS',
          year: 2026,
          sessions: [{ date: '2026-11-14', time: '18:00', version: 'VO', format: '2D', room: 'Sala 1' }],
          movie: filmMovie,
          tmdb_checked: true,
        },
      ],
    }
    let listed = 0
    let synopsisCalls = 0
    const budget = new Budget()
    budget.charge()
    const next = await advanceSync(
      state,
      {
        async list() {
          listed += 1
          return []
        },
        async sessions() {
          return []
        },
        async enrich() {
          return null
        },
        async ratings(movie) {
          return movie
        },
        async synopsis(movie, nos) {
          synopsisCalls += 1
          if (!budget.charge()) throw new Error('presupuesto')
          return { ...movie, overview: nos, synopsis_source: 'nos' }
        },
        async catalog() {
          if (!budget.charge()) throw new Error('presupuesto')
        },
        async save() {
          if (!budget.charge()) throw new Error('presupuesto')
        },
      },
      budget,
      NOW,
    )
    expect(listed).toBe(0)
    expect(synopsisCalls).toBe(1)
    expect(next.phase).toBe('ready')
    expect(next.films[0]?.movie?.overview).toBe('Texto NOS')
    expect(needsSynopsis(next.films[0]?.movie ?? null)).toBe(false)
    expect(budget.used).toBeLessThanOrEqual(SUBREQUEST_BUDGET)
  })
})

describe('volcado al catálogo', () => {
  function readyState(overrides: Partial<SyncState> = {}): SyncState {
    return {
      ...emptySync(),
      phase: 'ready',
      fetched_at: NOW.toISOString(),
      films: [
        {
          nos_id: 'nos-1',
          nos_title: 'Filme 1',
          nos_original_title: 'Film 1',
          nos_url: 'https://www.cinemas.nos.pt/filmes/film-1.html',
          nos_poster_url: null,
          nos_genre: 'Drama',
          nos_synopsis: null,
          year: 2026,
          sessions: [{ date: '2026-11-14', time: '18:00', version: 'VO', format: '2D', room: 'Sala 1' }],
          movie: movie(1),
          tmdb_checked: true,
        },
      ],
      ...overrides,
    }
  }

  function countingIo(budget: Budget, failCatalog = false) {
    const calls = { list: 0, catalog: 0, save: 0 }
    const io: SyncIO = {
      async list() {
        calls.list += 1
        return []
      },
      async sessions() {
        return []
      },
      async enrich() {
        return null
      },
      async ratings(item) {
        return item
      },
      async synopsis(item) {
        return item
      },
      async catalog() {
        calls.catalog += 1
        if (!budget.charge()) throw new Error('presupuesto')
        if (failCatalog) throw new Error('Supabase 404')
      },
      async save() {
        calls.save += 1
        if (!budget.charge()) throw new Error('presupuesto')
      },
    }
    return { io, calls }
  }

  it('vuelca al catálogo al cerrar el cartel y no repite en el siguiente tick', async () => {
    const listings = [0, 1, 2].map(listing)
    const { state } = await runUntilFresh(listings, 4)
    expect(state.catalog_synced_for).toBe(state.fetched_at)
    expect(needsCatalogSync(state)).toBe(false)

    const budget = new Budget()
    const { io, calls } = countingIo(budget)
    await advanceSync(state, io, budget, NOW)
    expect(calls).toEqual({ list: 0, catalog: 0, save: 0 })
  })

  it('un cartel fresco sin volcar (primer despliegue) solo gasta dos llamadas', async () => {
    const budget = new Budget()
    budget.charge()
    const { io, calls } = countingIo(budget)
    const next = await advanceSync(readyState(), io, budget, NOW)
    expect(calls).toEqual({ list: 0, catalog: 1, save: 1 })
    expect(budget.used).toBe(3)
    expect(next.catalog_synced_for).toBe(NOW.toISOString())
  })

  it('si el volcado falla, no lo marca y lo reintenta en el siguiente tick', async () => {
    const budget = new Budget()
    const failing = countingIo(budget, true)
    const failed = await advanceSync(readyState(), failing.io, budget, NOW)
    expect(failing.calls.save).toBe(0)
    expect(failed.catalog_synced_for).toBeNull()
    expect(needsCatalogSync(failed)).toBe(true)

    const retryBudget = new Budget()
    const retry = countingIo(retryBudget)
    const next = await advanceSync(failed, retry.io, retryBudget, NOW)
    expect(retry.calls.catalog).toBe(1)
    expect(next.catalog_synced_for).toBe(NOW.toISOString())
  })

  it('no vuelca sin presupuesto para la llamada y la marca', async () => {
    const budget = new Budget(1)
    const { io, calls } = countingIo(budget)
    const next = await advanceSync(readyState(), io, budget, NOW)
    expect(calls.catalog).toBe(0)
    expect(needsCatalogSync(next)).toBe(true)
  })

  it('un cartel sin fichas TMDB no llama al catálogo', () => {
    const state = readyState()
    const film = state.films[0]
    if (film) film.movie = null
    expect(needsCatalogSync(state)).toBe(false)
  })

  it('un cartel nuevo vuelve a pedir volcado aunque el anterior estuviera volcado', () => {
    const state = readyState({ catalog_synced_for: '2026-11-14T05:00:00.000Z' })
    expect(needsCatalogSync(state)).toBe(true)
    expect(needsCatalogSync({ ...state, catalog_synced_for: '2026-11-14T12:00:00+00:00' })).toBe(false)
  })
})

describe('needsRatings', () => {
  const now = Date.parse('2026-11-22T12:00:00Z')

  it('reintenta las fichas de OMDb sin nota después de tres días', () => {
    const base = movie(1)
    const miss = { ...base, imdb_rating: null, rt_score: null, ratings_source: 'omdb' as const, ratings_checked_at: '2026-11-18T12:00:00.000Z' }
    expect(needsRatings({ ...miss, ratings_checked_at: '2026-11-20T12:00:00.000Z' }, true, now)).toBe(false)
    expect(needsRatings(miss, true, now)).toBe(true)
    expect(needsRatings({ ...miss, ratings_checked_at: null }, true, now)).toBe(true)
  })

  it('no reintenta si ya hay IMDb o RT y la nota es reciente', () => {
    const base = movie(1)
    const recent = '2026-11-21T12:00:00.000Z'
    expect(needsRatings({ ...base, ratings_source: 'omdb', imdb_rating: 7.1, rt_score: null, ratings_checked_at: recent }, true, now)).toBe(false)
    expect(needsRatings({ ...base, ratings_source: 'catalog', ratings_checked_at: recent }, true, now)).toBe(false)
  })

  it('refresca las notas de cartelera cada tres días aunque ya haya IMDb', () => {
    const stale = { ...movie(1), ratings_source: 'omdb' as const, imdb_rating: 7.1, rt_score: null, ratings_checked_at: '2026-11-18T12:00:00.000Z' }
    expect(needsRatings(stale, true, now)).toBe(true)
  })

  it('reintenta fichas de una revisión de notas anterior', () => {
    const recent = '2026-11-21T12:00:00.000Z'
    const current = { ...movie(1), ratings_source: 'imdb' as const, imdb_id: 'tt38773219', imdb_rating: null, rt_score: 54, ratings_checked_at: recent, ratings_revision: 3 }
    expect(needsRatings(current, true, now)).toBe(false)
    expect(needsRatings({ ...current, ratings_revision: null }, true, now)).toBe(true)
    expect(needsRatings({ ...current, ratings_revision: 2 }, true, now)).toBe(true)
  })

  it('rellena las fichas de OMDb con nota pero sin fecha de comprobación', () => {
    const scored = { ...movie(1), ratings_source: 'omdb' as const, imdb_rating: 6.7, rt_score: null, ratings_checked_at: null, imdb_id: 'tt2321555' }
    expect(needsRatings(scored, true, now)).toBe(true)
    expect(needsRatings({ ...scored, ratings_checked_at: '2026-11-21T12:00:00.000Z' }, true, now)).toBe(false)
  })

  it('consulta IMDb directo si OMDb no trajo nota y hay id, aunque se haya mirado hoy', () => {
    const miss = {
      ...movie(1),
      imdb_id: 'tt38773219',
      imdb_rating: null,
      rt_score: null,
      ratings_source: 'omdb' as const,
      ratings_checked_at: '2026-11-22T11:00:00.000Z',
    }
    expect(needsRatings(miss, true, now)).toBe(true)
    expect(needsRatings({ ...miss, ratings_source: 'imdb' as const }, true, now)).toBe(false)
  })

  it('reintenta las omitidas cuando se puede consultar OMDb', () => {
    const skipped = { ...movie(1), imdb_rating: null, rt_score: null, ratings_source: 'skipped' as const, ratings_checked_at: null, imdb_id: null }
    expect(needsRatings(skipped, false, now)).toBe(false)
    expect(needsRatings(skipped, true, now)).toBe(true)
  })
})
