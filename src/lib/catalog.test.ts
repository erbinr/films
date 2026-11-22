import { describe, expect, it } from 'vitest'
import { filterMovies, moviesOnShelf, pickSuggestionDate, youtubeId } from '@/lib/catalog'
import { visibleRatings } from '@/lib/format'
import type { MovieDetails } from '@/lib/types'

const movie = (patch: Partial<MovieDetails>): MovieDetails => ({
  id: patch.id ?? '1',
  tmdb_id: 1,
  imdb_id: null,
  title: patch.title ?? 'Dune',
  original_title: patch.original_title ?? null,
  original_language: patch.original_language ?? null,
  title_es: patch.title_es ?? null,
  title_pt: patch.title_pt ?? null,
  title_en: patch.title_en ?? null,
  year: patch.year ?? 2024,
  genres: patch.genres ?? ['Ciencia ficción'],
  runtime: 100,
  overview: null,
  poster_url: null,
  backdrop_url: null,
  trailer_url: null,
  imdb_rating: patch.imdb_rating ?? null,
  rt_score: patch.rt_score ?? null,
  tmdb_vote_average: patch.tmdb_vote_average ?? null,
  director: 'Denis Villeneuve',
  availability: patch.availability ?? [],
})

describe('pickSuggestionDate', () => {
  it('usa hoy, o la fecha más reciente que ya pasó', () => {
    expect(pickSuggestionDate(['2026-11-01', '2026-11-14', '2026-12-01'], '2026-11-14')).toBe('2026-11-14')
    expect(pickSuggestionDate(['2026-11-01', '2026-12-01'], '2026-11-14')).toBe('2026-11-01')
    expect(pickSuggestionDate(['2026-12-01'], '2026-11-14')).toBe('2026-12-01')
    expect(pickSuggestionDate([], '2026-11-14')).toBeNull()
  })
})

describe('visibleRatings', () => {
  it('reserva TMDB para cuando no hay IMDb ni RT', () => {
    expect(visibleRatings({ imdb_rating: 8.2, rt_score: 95, tmdb_vote_average: 7 })).toEqual({
      imdb: 8.2,
      rt: 95,
      tmdb: null,
    })
    expect(visibleRatings({ imdb_rating: null, rt_score: null, tmdb_vote_average: 7.4 }).tmdb).toBe(7.4)
    expect(visibleRatings({ imdb_rating: null, rt_score: null, tmdb_vote_average: 0 }).tmdb).toBeNull()
  })
})

describe('filterMovies', () => {
  const rows = [
    movie({
      id: 'a',
      title: 'Dune: Part Two',
      imdb_rating: 8.4,
      rt_score: 92,
      availability: [
        {
          id: '1',
          movie_id: 'a',
          provider: 'prime',
          type: 'subscription',
          price_eur: null,
          url: null,
          country: 'PT',
          checked_at: '',
        },
      ],
    }),
    movie({
      id: 'b',
      title: 'F1',
      genres: ['Acción'],
      imdb_rating: 7.6,
      rt_score: 82,
      availability: [
        {
          id: '2',
          movie_id: 'b',
          provider: 'appletv_plus',
          type: 'subscription',
          price_eur: null,
          url: null,
          country: 'PT',
          checked_at: '',
        },
      ],
    }),
  ]

  it('filtra por proveedor y nota mínima', () => {
    const visible = filterMovies(rows, {
      q: 'dune',
      provider: 'prime',
      genre: '',
      minImdb: 8,
      minRt: null,
      type: 'subscription',
      sort: 'imdb',
    })
    expect(visible.map((item) => item.id)).toEqual(['a'])
  })
})

describe('moviesOnShelf', () => {
  it('esconde vistas y ocultas de la sala', () => {
    const rows = [movie({ id: 'a' }), movie({ id: 'b', title: 'F1' }), movie({ id: 'c', title: 'I Swear' })]
    const visible = moviesOnShelf(
      rows,
      [
        { movie_id: 'a', status: 'watched' },
        { movie_id: 'c', status: 'not_interested' },
      ],
      'sala',
    )
    expect(visible.map((item) => item.id)).toEqual(['b'])
    expect(moviesOnShelf(rows, [{ movie_id: 'a', status: 'watched' }], 'vistas').map((item) => item.id)).toEqual(['a'])
  })
})

describe('youtubeId', () => {
  it('lee el id de una url de YouTube', () => {
    expect(youtubeId('https://www.youtube.com/watch?v=Way9Dexny3w')).toBe('Way9Dexny3w')
    expect(youtubeId(null)).toBeNull()
  })
})
