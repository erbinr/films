import { describe, expect, it } from 'vitest'
import {
  drawOne,
  isHorrorMovie,
  mergeHouseholdStatuses,
  readSorteoOptions,
  writeSorteoOptions,
  clampCount,
  defaultSorteoOptions,
  runtimeLabel,
  shuffle,
  sorteoCandidates,
  sorteoGenres,
  type SorteoOptions,
} from '@/lib/sorteo'
import type { Availability, MovieDetails, UserStatus } from '@/lib/types'

const movie = (patch: Partial<MovieDetails> & { id: string }): MovieDetails => ({
  tmdb_id: 1,
  imdb_id: null,
  title: patch.title ?? patch.id,
  original_title: patch.original_title ?? patch.title ?? patch.id,
  original_language: 'en',
  title_es: null,
  title_pt: null,
  title_en: null,
  year: 2024,
  country_code: null,
  genres: patch.genres ?? ['Drama'],
  runtime: patch.runtime ?? 110,
  overview: null,
  poster_url: patch.poster_url ?? 'https://example.com/p.jpg',
  backdrop_url: null,
  trailer_url: null,
  imdb_rating: 7,
  rt_score: 80,
  metascore: null,
  catalog_visible: true,
  catalog_source: 'catalog',
  in_cinema: false,
  cinema_left_at: null,
  cinema_first_seen_at: null,
  tmdb_vote_average: 7,
  director: 'Alguien',
  main_cast: null,
  created_at: '2026-01-01T00:00:00Z',
  availability: patch.availability ?? [],
  ...patch,
})

const offer = (provider: string, type: Availability['type'] = 'subscription'): Availability => ({
  id: `${provider}-${type}`,
  movie_id: 'x',
  provider,
  type,
  price_eur: type === 'subscription' ? null : 4.99,
  url: null,
  country: 'PT',
  checked_at: '',
})

const status = (movieId: string, value: UserStatus['status']): UserStatus => ({
  id: movieId,
  user_id: 'u',
  movie_id: movieId,
  status: value,
  rating: null,
  watched_at: null,
  created_at: '2026-01-01T00:00:00Z',
})

const options = (patch: Partial<SorteoOptions> = {}): SorteoOptions => ({ forTwo: false, genres: [], maxRuntime: null, includeBuy: false, count: 1, ai: false, ...patch })

const rows = [
  movie({ id: 'drama', genres: ['Drama'], runtime: 100, availability: [offer('netflix')] }),
  movie({ id: 'scifi', genres: ['Ciencia ficción', 'Aventura'], runtime: 160, availability: [offer('prime')] }),
  movie({ id: 'comedy', genres: ['Comedia'], runtime: 95, availability: [offer('appletv_store', 'rent')] }),
  movie({ id: 'horror', genres: ['Terror'], runtime: 90, availability: [offer('netflix')] }),
  movie({ id: 'nowhere', genres: ['Drama'], runtime: 90, availability: [] }),
]

describe('isHorrorMovie', () => {
  it('detecta terror y horror, con o sin acentos', () => {
    expect(isHorrorMovie(movie({ id: 't', genres: ['Terror'] }))).toBe(true)
    expect(isHorrorMovie(movie({ id: 'h', genres: ['Horror'] }))).toBe(true)
    expect(isHorrorMovie(movie({ id: 'd', genres: ['Drama'] }))).toBe(false)
  })
})

describe('sorteoCandidates', () => {
  it('deja fuera terror, lo visto, lo oculto y lo que no está en el país', () => {
    const ids = sorteoCandidates(rows, [status('drama', 'watched')], options({ includeBuy: true }), 'PT').map((item) => item.id)
    expect(ids).toEqual(['scifi', 'comedy'])
  })
  it('por defecto solo lo que se puede ver con suscripción; el interruptor añade comprar', () => {
    expect(sorteoCandidates(rows, [], options(), 'PT').map((item) => item.id)).toEqual(['drama', 'scifi'])
    expect(sorteoCandidates(rows, [], options({ includeBuy: true }), 'PT').map((item) => item.id)).toContain('comedy')
  })
  it('filtra por varios géneros (cualquiera) y por duración máxima', () => {
    expect(sorteoCandidates(rows, [], options({ genres: ['Drama', 'Aventura'] }), 'PT').map((item) => item.id)).toEqual(['drama', 'scifi'])
    expect(sorteoCandidates(rows, [], options({ maxRuntime: 120 }), 'PT').map((item) => item.id)).toEqual(['drama'])
    expect(sorteoCandidates(rows, [], options(), 'ES')).toEqual([])
  })
})

describe('sorteoGenres', () => {
  it('ordena por frecuencia y nunca ofrece terror', () => {
    expect(sorteoGenres(rows)).toEqual(['Drama', 'Aventura', 'Ciencia ficción', 'Comedia'])
  })
})

describe('drawOne', () => {
  it('no repite la anterior si hay otra', () => {
    expect(drawOne(rows.slice(0, 2), 'drama', () => 0)?.id).toBe('scifi')
    expect(drawOne(rows.slice(0, 1), 'drama', () => 0)?.id).toBe('drama')
    expect(drawOne([], null)).toBeNull()
  })
})

describe('opciones', () => {
  it('textos de duración y lectura defensiva de lo guardado', () => {
    expect(runtimeLabel(150)).toBe('Hasta 2 h 30')
    expect(runtimeLabel(120)).toBe('Hasta 2 h')
    expect(runtimeLabel(null)).toBe('Sin límite')
    expect(readSorteoOptions({ getItem: () => '{"genres":["Drama",3],"maxRuntime":null,"includeBuy":true}' })).toEqual({
      forTwo: true,
      genres: ['Drama'],
      maxRuntime: null,
      includeBuy: true,
      count: 1,
      ai: true,
    })
    expect(readSorteoOptions({ getItem: () => 'x' }).maxRuntime).toBe(150)
  })
  it('«¿Cuántas opciones?» va de 1 a 4, por defecto 1, y se recuerda', () => {
    expect(defaultSorteoOptions.count).toBe(1)
    expect(readSorteoOptions({ getItem: () => '{"count":3,"ai":false}' })).toMatchObject({ count: 3, ai: false })
    expect(readSorteoOptions({ getItem: () => '{"count":9}' }).count).toBe(4)
    expect(readSorteoOptions({ getItem: () => '{"count":0}' }).count).toBe(1)
    expect(readSorteoOptions({ getItem: () => '{"count":"x"}' }).count).toBe(1)
    expect([clampCount(2.4), clampCount(-1), clampCount(null), clampCount(4)]).toEqual([2, 1, 1, 4])
    let saved = ''
    writeSorteoOptions({ setItem: (_key, value) => (saved = value) }, { ...defaultSorteoOptions, count: 2 })
    expect(readSorteoOptions({ getItem: () => saved }).count).toBe(2)
  })
})

describe('shuffle', () => {
  it('no pierde elementos', () => {
    expect(shuffle(['a', 'b', 'c'], () => 0).sort()).toEqual(['a', 'b', 'c'])
  })
})


describe('mergeHouseholdStatuses', () => {
  it('si uno la ocultó o la vio, cuenta para los dos', () => {
    const merged = mergeHouseholdStatuses(
      [{ id: '1', user_id: 'a', movie_id: 'm', status: 'watchlist', rating: null, watched_at: null, created_at: '' }],
      [{ id: '2', user_id: 'b', movie_id: 'm', status: 'watched', rating: 8, watched_at: null, created_at: '' }],
    )
    expect(merged).toHaveLength(1)
    expect(merged[0]?.status).toBe('watched')
  })
})
