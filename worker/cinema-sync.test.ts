import { describe, expect, it } from 'vitest'
import {
  Budget,
  SUBREQUEST_BUDGET,
  advanceSync,
  applyShowtimes,
  emptySync,
  needsCatalogSync,
  needsList,
  needsRatings,
  needsSynopsis,
  progressOf,
  type BillFilm,
  type StoredMovie,
  type SyncIO,
  type SyncState,
} from './cinema-sync'
import type { Showing } from './showtimes'

const NOW = new Date('2026-11-14T12:00:00Z')

function session(date: string, time = '18:00') {
  return { date, time, version: null, format: null, room: null }
}

function showing(index: number, date = '2026-11-14'): Showing {
  return { title: `Filme ${index}`, sessions: [session(date)] }
}

function billFilm(patch: Partial<BillFilm> = {}): BillFilm {
  return {
    nos_id: 'nos-1',
    nos_title: 'Filme 1',
    nos_original_title: 'Film 1',
    nos_url: 'https://www.cinemas.nos.pt/filmes/film-1.html',
    nos_poster_url: null,
    nos_genre: 'Drama',
    nos_synopsis: null,
    year: 2026,
    sessions: [session('2026-11-14')],
    movie: movie(1),
    tmdb_checked: true,
    ...patch,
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

function ioFor(budget: Budget, showings: Showing[], enrichCost: number): SyncIO {
  return {
    async list() {
      if (!budget.charge()) throw new Error('presupuesto')
      return showings
    },
    async enrich(film) {
      for (let step = 0; step < enrichCost; step += 1) {
        if (!budget.charge()) throw new Error('presupuesto')
      }
      return movie(Number(film.nos_title.replace('Filme ', '')))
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

async function runUntilFresh(showings: Showing[], enrichCost: number, seed?: SyncState) {
  let state = seed ?? emptySync()
  let invocations = 0
  let maxUsed = 0
  while (invocations < 20 && !progressOf(state, 0, NOW.getTime()).fresh) {
    invocations += 1
    const budget = new Budget()
    budget.charge()
    state = await advanceSync(state, ioFor(budget, showings, enrichCost), budget, NOW)
    maxUsed = Math.max(maxUsed, budget.used)
  }
  return { state, invocations, maxUsed }
}

describe('advanceSync', () => {
  it('no pide nada cuando el cartel es de hoy y está completo', async () => {
    const state: SyncState = { ...emptySync(), fetched_at: NOW.toISOString() }
    const budget = new Budget()
    const next = await advanceSync(state, ioFor(budget, [], 4), budget, NOW)
    expect(budget.used).toBe(0)
    expect(progressOf(next, 0, NOW.getTime())).toMatchObject({ pending: 0, fresh: true })
  })

  it('guarda los horarios antes de pedir TMDB y sigue en la siguiente invocación', async () => {
    const budget = new Budget(8)
    budget.charge()
    const first = await advanceSync(emptySync(), ioFor(budget, [0, 1, 2].map((index) => showing(index)), 4), budget, NOW)
    expect(first.films).toHaveLength(3)
    expect(first.phase).toBe('enrich')
    expect(budget.used).toBeLessThanOrEqual(8)
    expect(progressOf(first, budget.used, NOW.getTime()).pending).toBeGreaterThan(0)
  })

  it('completa un cartel de 20 películas sin pasarse del presupuesto y sin volver a pedir horarios', async () => {
    const { state, maxUsed } = await runUntilFresh(Array.from({ length: 20 }, (_, index) => showing(index)), 4)
    expect(maxUsed).toBeLessThanOrEqual(SUBREQUEST_BUDGET)
    expect(state.films).toHaveLength(20)
    expect(state.films.every((film) => film.tmdb_checked && film.movie && film.year === 2026)).toBe(true)
    expect(state.attempts).toEqual([NOW.toISOString()])
  })

  it('si los horarios fallan, apunta el intento y conserva el cartel guardado', async () => {
    const saved: SyncState[] = []
    const budget = new Budget()
    const io: SyncIO = {
      ...ioFor(budget, [], 4),
      list: async () => { throw new Error('SerpApi respondió 429') },
      save: async (state) => { saved.push(structuredClone(state)) },
    }
    const state: SyncState = { ...emptySync(), fetched_at: '2026-11-13T06:00:00.000Z', films: [billFilm()] }
    await expect(advanceSync(state, io, budget, NOW)).rejects.toThrow('429')
    expect(saved).toHaveLength(1)
    expect(saved[0]).toMatchObject({ attempts: [NOW.toISOString()], fetched_at: '2026-11-13T06:00:00.000Z' })
    expect(saved[0]?.films).toHaveLength(1)
  })

  it('sin permiso para pedir horarios solo completa fichas', async () => {
    const budget = new Budget()
    const next = await advanceSync({ ...emptySync(), films: [billFilm()] }, { ...ioFor(budget, [], 4), list: undefined }, budget, NOW)
    expect(next.attempts).toEqual([])
    expect(next.films).toHaveLength(1)
  })

  it('rellena la sinopsis de una ficha ya cacheada sin volver a pedir el cartel', async () => {
    const filmMovie = movie(1)
    filmMovie.synopsis_source = null
    filmMovie.overview = null
    const state: SyncState = {
      ...emptySync(),
      phase: 'ready',
      fetched_at: NOW.toISOString(),
      films: [billFilm({ movie: filmMovie, nos_synopsis: 'Texto NOS' })],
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
      films: [billFilm()],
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
    const { state } = await runUntilFresh([0, 1, 2].map((index) => showing(index)), 4)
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

describe('needsList', () => {
  const at = (iso: string) => new Date(iso)
  const due = { fetched_at: '2026-12-24T05:00:00.000Z', attempts: [] as string[] }

  it('una vez al día, desde las 5:00 de Lisboa', () => {
    expect(needsList(due, at('2026-12-25T04:50:00Z'))).toBe(false)
    expect(needsList(due, at('2026-12-25T05:00:00Z'))).toBe(true)
    expect(needsList({ ...due, fetched_at: '2026-12-25T05:00:00.000Z' }, at('2026-12-25T23:00:00Z'))).toBe(false)
    expect(needsList({ fetched_at: null, attempts: [] }, at('2026-12-25T12:00:00Z'))).toBe(true)
  })

  it('tras un fallo espera una hora y se rinde al tercer intento del día', () => {
    const attempts = ['2026-12-25T05:00:00.000Z']
    expect(needsList({ ...due, attempts }, at('2026-12-25T05:50:00Z'))).toBe(false)
    expect(needsList({ ...due, attempts }, at('2026-12-25T06:00:00Z'))).toBe(true)
    const three = [...attempts, '2026-12-25T06:00:00.000Z', '2026-12-25T07:00:00.000Z']
    expect(needsList({ ...due, attempts: three }, at('2026-12-25T20:00:00Z'))).toBe(false)
    expect(needsList({ ...due, attempts: three }, at('2026-12-26T05:00:00Z'))).toBe(true)
  })
})

describe('applyShowtimes', () => {
  const now = new Date('2026-12-25T09:35:00Z')
  const seeded = (films: BillFilm[], cache: SyncState['cache'] = {}) => ({ ...emptySync(), films, cache })

  it('conserva la ficha aunque Google escriba el título de otra forma', () => {
    const asterix = billFilm({ nos_id: 'asterix', nos_title: 'Astérix - O Reino da Núbia (VP)', nos_original_title: 'Astérix et le Royaume de Nubie' })
    const angry = billFilm({ nos_id: 'angry', nos_title: 'Angry Birds 3 - O Filme (VP)', nos_original_title: 'The Angry Birds Movie 3' })
    const state = seeded([asterix, angry])
    applyShowtimes(state, [
      { title: 'Astérix - Le Royaume de Nubie', sessions: [session('2026-12-26')] },
      { title: 'Angry Birds 3: O Filme', sessions: [session('2026-12-26')] },
    ], now)
    expect(state.films.map((film) => film.nos_id).sort()).toEqual(['angry', 'asterix'])
    expect(state.films.every((film) => film.tmdb_checked && film.sessions.length === 1)).toBe(true)
  })

  it('no confunde entregas de una saga', () => {
    const state = seeded([billFilm({ nos_title: 'Angry Birds 2 - O Filme', nos_original_title: null, movie: null })])
    applyShowtimes(state, [{ title: 'Angry Birds 3: O Filme', sessions: [session('2026-12-26')] }], now)
    expect(state.films).toHaveLength(1)
    expect(state.films[0]).toMatchObject({ nos_id: 'google-angry-birds-3-o-filme', tmdb_checked: false })
  })

  it('una película que vuelve recupera su ficha de la caché', () => {
    const state = seeded([], { 'film 7|2026': { movie: movie(7), at: NOW.toISOString() } })
    applyShowtimes(state, [showing(7, '2026-12-26')], now)
    expect(state.films[0]).toMatchObject({ tmdb_checked: true, year: 2026, movie: { tmdb_id: 1007 } })
  })

  it('si Google no trae hoy, conserva lo de hoy que ya se sabía', () => {
    const both = billFilm({ sessions: [session('2026-12-24'), session('2026-12-25', '21:00')] })
    const lastDay = billFilm({ nos_id: 'last', nos_title: 'Eu Sou Rocky', nos_original_title: null, movie: null, sessions: [session('2026-12-25')] })
    const state = seeded([both, lastDay])
    applyShowtimes(state, [showing(1, '2026-12-26')], now)
    expect(state.films.map((film) => [film.nos_id, film.sessions.map((item) => item.date)])).toEqual([
      ['last', ['2026-12-25']],
      ['nos-1', ['2026-12-25', '2026-12-26']],
    ])
  })

  it('quita lo que salió del cartel y guarda lo que es posterior a lo que cubre Google', () => {
    const gone = billFilm({ nos_id: 'gone', nos_title: 'Eu Sou Rocky', movie: null, sessions: [session('2026-12-26')] })
    const opera = billFilm({ nos_id: 'opera', nos_title: 'RBO - Tosca', movie: null, sessions: [session('2027-05-05', '19:00')] })
    const state = seeded([gone, opera])
    applyShowtimes(state, [showing(1, '2026-12-30')], now)
    expect(state.films.map((film) => film.nos_id)).toEqual(['google-filme-1', 'opera'])
    expect(state).toMatchObject({ phase: 'enrich', fetched_at: now.toISOString() })
  })
})
