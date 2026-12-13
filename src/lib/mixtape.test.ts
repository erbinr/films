import { describe, expect, it } from 'vitest'
import { mixtapeFor } from '@/lib/mixtape'
import type { Availability, MovieDetails } from '@/lib/types'

const offer = (country: string): Availability[] => [
  { id: '1', movie_id: 'x', provider: 'netflix', type: 'subscription', price_eur: null, url: null, country, checked_at: '' },
]

const movie = (patch: Partial<MovieDetails> & { id: string }): MovieDetails => ({
  tmdb_id: 1,
  imdb_id: null,
  title: patch.id,
  original_title: patch.id,
  original_language: 'en',
  title_es: null,
  title_pt: null,
  title_en: null,
  year: 2020,
  country_code: null,
  genres: ['Drama'],
  runtime: 110,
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
  availability: offer('PT'),
  ...patch,
})

describe('mixtapeFor', () => {
  it('elige tres películas afines, disponibles y sin terror', () => {
    const loved = movie({ id: 'loved', genres: ['Drama', 'Ciencia ficción'], year: 2021 })
    const picks = mixtapeFor(loved, [
      loved,
      movie({ id: 'close', genres: ['Drama', 'Ciencia ficción'], imdb_rating: 8, year: 2022 }),
      movie({ id: 'drama', genres: ['Drama'], imdb_rating: 7.5, year: 2019 }),
      movie({ id: 'also', genres: ['Ciencia ficción'], imdb_rating: 7.2, year: 2018 }),
      movie({ id: 'horror', genres: ['Terror', 'Drama'], imdb_rating: 9 }),
      movie({ id: 've-only', genres: ['Drama'], availability: offer('VE') }),
    ], 'PT')
    expect(picks.map((item) => item.id)).toEqual(['close', 'drama', 'also'])
  })
})
