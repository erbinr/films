import { describe, expect, it } from 'vitest'
import { isHorrorMovie, mergeHouseholdStatuses, pickSorteo, shuffle, sorteoPool, type SorteoAnswers } from '@/lib/sorteo'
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
  genres: patch.genres ?? ['Drama'],
  runtime: patch.runtime ?? 110,
  overview: null,
  poster_url: patch.poster_url ?? 'https://example.com/p.jpg',
  backdrop_url: null,
  trailer_url: null,
  imdb_rating: 7,
  rt_score: 80,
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

const answers = (patch: Partial<SorteoAnswers> = {}): SorteoAnswers => ({
  count: 2,
  moods: [],
  duration: 'any',
  where: 'any',
  excludeWatched: true,
  forTwo: false,
  ...patch,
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

describe('isHorrorMovie', () => {
  it('detecta terror y horror, con o sin acentos', () => {
    expect(isHorrorMovie(movie({ id: 't', genres: ['Terror'] }))).toBe(true)
    expect(isHorrorMovie(movie({ id: 'h', genres: ['Horror'] }))).toBe(true)
    expect(isHorrorMovie(movie({ id: 'd', genres: ['Drama'] }))).toBe(false)
  })
})

describe('sorteoPool', () => {
  const rows = [
    movie({ id: 'drama', genres: ['Drama'], runtime: 100, availability: [offer('netflix')] }),
    movie({ id: 'long', genres: ['Comedia'], runtime: 160, availability: [offer('prime')] }),
    movie({ id: 'scifi', genres: ['Ciencia ficción', 'Aventura'], runtime: 140, availability: [offer('appletv_plus')] }),
    movie({ id: 'rent', genres: ['Acción'], runtime: 90, availability: [offer('appletv_store', 'rent')] }),
    movie({ id: 'horror', genres: ['Terror'], runtime: 90, availability: [offer('netflix')] }),
  ]

  it('nunca incluye terror y excluye no me interesa', () => {
    const pool = sorteoPool(rows, [status('drama', 'not_interested')], answers())
    expect(pool.map((item) => item.id).sort()).toEqual(['long', 'rent', 'scifi'])
  })

  it('filtra por ánimo, duración y catálogo', () => {
    const pool = sorteoPool(rows, [], answers({ moods: ['scifi'], duration: 'under2h30', where: 'appletv_plus' }))
    expect(pool.map((item) => item.id)).toEqual(['scifi'])
  })

  it('acepta varios géneros con lógica OR y, si no hay ninguno, cualquiera', () => {
    const mixed = sorteoPool(rows, [], answers({ moods: ['drama', 'comedy'] }))
    expect(mixed.map((item) => item.id).sort()).toEqual(['drama', 'long'])
    const any = sorteoPool(rows, [], answers({ moods: [] }))
    expect(any.map((item) => item.id).sort()).toEqual(['drama', 'long', 'rent', 'scifi'])
  })

  it('excluye vistas cuando se pide', () => {
    const hidden = sorteoPool(rows, [status('rent', 'watched')], answers({ excludeWatched: true }))
    expect(hidden.some((item) => item.id === 'rent')).toBe(false)
    const shown = sorteoPool(rows, [status('rent', 'watched')], answers({ excludeWatched: false }))
    expect(shown.some((item) => item.id === 'rent')).toBe(true)
  })
})

describe('pickSorteo', () => {
  const rows = [
    movie({ id: 'a', genres: ['Drama'], runtime: 100, availability: [offer('netflix')] }),
    movie({ id: 'b', genres: ['Drama'], runtime: 105, availability: [offer('netflix')] }),
    movie({ id: 'c', genres: ['Comedia'], runtime: 160, availability: [offer('prime')] }),
  ]
  const first = () => 0

  it('elige al azar sin repetir y respeta el cupo', () => {
    const result = pickSorteo(rows, [], answers({ count: 2, moods: ['drama'], where: 'netflix' }), first)
    expect(result.picks.map((item) => item.id).sort()).toEqual(['a', 'b'])
    expect(result.relaxed).toEqual([])
  })

  it('relaja filtros en orden y deja una nota', () => {
    const result = pickSorteo(
      rows,
      [],
      answers({ count: 3, moods: ['comedy'], duration: 'under2h', where: 'netflix' }),
      first,
    )
    expect(result.relaxed).toEqual(['duration', 'mood', 'where'])
    expect(result.picks).toHaveLength(3)
    expect(result.notes[0]).toMatch(/duración/)
    expect(result.notes.some((note) => /género/.test(note))).toBe(true)
    expect(isHorrorMovie(movie({ id: 'horror', genres: ['Terror'] }))).toBe(true)
    expect(result.picks.every((item) => item.id !== 'horror')).toBe(true)
  })

  it('no incluye terror ni al relajar', () => {
    const mixed = [...rows, movie({ id: 'horror', genres: ['Terror'], runtime: 80, availability: [offer('netflix')] })]
    const result = pickSorteo(mixed, [], answers({ count: 4, moods: ['action'] }), first)
    expect(result.picks.some((item) => item.id === 'horror')).toBe(false)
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
