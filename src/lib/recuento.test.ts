import { describe, expect, it } from 'vitest'
import { buildRecuento, recuentoPeriods } from '@/lib/recuento'
import type { MovieDetails, UserStatus } from '@/lib/types'

const movie = (id: string): MovieDetails =>
  ({
    id,
    tmdb_id: 1,
    imdb_id: null,
    title: id,
    original_title: id,
    original_language: 'en',
    title_es: null,
    title_pt: null,
    title_en: null,
    year: 2024,
    country_code: null,
    genres: ['Drama'],
    runtime: 100,
    overview: null,
    poster_url: null,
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
    director: null,
    main_cast: null,
    created_at: null,
    availability: [],
  }) as MovieDetails

const status = (movieId: string, watchedAt: string, rating: number | null = 8): UserStatus => ({
  id: movieId,
  user_id: 'u',
  movie_id: movieId,
  status: 'watched',
  rating,
  watched_at: watchedAt,
  created_at: watchedAt,
})

describe('recuentoPeriods', () => {
  it('en julio ofrece el semestre y el año', () => {
    const periods = recuentoPeriods(new Date('2026-07-02T12:00:00Z'))
    expect(periods.map((item) => item.half)).toEqual(['first', 'year'])
  })

  it('en marzo solo ofrece el año', () => {
    expect(recuentoPeriods(new Date('2026-03-02T12:00:00Z')).map((item) => item.half)).toEqual(['year'])
  })
})

describe('buildRecuento', () => {
  it('cuenta lo visto en el periodo y calcula la media', () => {
    const recap = buildRecuento(
      [movie('a'), movie('b'), movie('c')],
      [
        status('a', '2026-02-01T20:00:00Z', 8),
        status('b', '2026-08-01T20:00:00Z', 6),
        status('c', '2025-12-31T20:00:00Z', 10),
      ],
      { year: 2026, half: 'first', start: '2026-01-01', end: '2026-06-30', label: 's1' },
    )
    expect(recap.count).toBe(1)
    expect(recap.average).toBe(8)
    expect(recap.watched[0]?.movie.id).toBe('a')
  })
})
