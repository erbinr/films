import { describe, expect, it } from 'vitest'
import { catalogPayload, catalogRow } from './cinema-catalog'
import type { BillFilm, StoredMovie } from './cinema-sync'

function movie(overrides: Partial<StoredMovie> = {}): StoredMovie {
  return {
    tmdb_id: 1001,
    title: 'Film',
    original_title: 'Film',
    original_language: 'en',
    title_es: 'Película',
    title_pt: 'Filme',
    title_en: 'Film',
    year: 2026,
    runtime: 118,
    genres: ['Drama'],
    poster_url: 'https://image.tmdb.org/t/p/w780/a.jpg',
    trailer_url: null,
    tmdb_vote_average: 7.25,
    director: 'Alguien',
    imdb_id: 'tt1234567',
    imdb_rating: 7.4,
    rt_score: 88,
    metascore: 71,
    country_code: 'US',
    country_name: 'Estados Unidos',
    ratings_source: 'omdb',
    ratings_checked_at: null,
    ratings_revision: 3,
    overview: 'Sinopsis.',
    synopsis_source: 'tmdb-es',
    ...overrides,
  }
}

function film(nosId: string, stored: StoredMovie | null): BillFilm {
  return {
    nos_id: nosId,
    nos_title: 'Filme',
    nos_original_title: null,
    nos_url: '',
    nos_poster_url: null,
    nos_genre: null,
    nos_synopsis: null,
    year: 2026,
    sessions: [{ date: '2026-11-14', time: '18:00', version: 'VO', format: '2D', room: 'Sala 1' }],
    movie: stored,
    tmdb_checked: true,
  }
}

describe('catalogPayload', () => {
  it('manda solo las películas con ficha TMDB y sin duplicar la misma película', () => {
    const payload = catalogPayload([
      film('a', movie()),
      film('b', movie({ title: 'Film (VP)' })),
      film('c', null),
      film('d', movie({ tmdb_id: 2002, title: 'Otra' })),
    ])
    expect(payload.p_on_bill).toEqual([1001, 2002])
    expect(payload.p_movies.map((row) => row.title)).toEqual(['Film', 'Otra'])
  })

  it('no manda columnas que no existen en films_movies', () => {
    const row = catalogRow(movie())
    expect(row).not.toHaveProperty('country_name')
    expect(row).not.toHaveProperty('ratings_source')
    expect(row).not.toHaveProperty('synopsis_source')
    expect(row?.tmdb_vote_average).toBe(7.3)
  })

  it('anula los valores que romperían un check de films_movies', () => {
    const row = catalogRow(
      movie({
        imdb_id: 'nm123',
        original_language: 'EN-us',
        year: 1700,
        runtime: 0,
        imdb_rating: 11,
        rt_score: 101,
        metascore: 7.5,
        country_code: 'usa',
        genres: ['Drama', ' ', 'Thriller'],
      }),
    )
    expect(row).toMatchObject({
      imdb_id: null,
      original_language: null,
      year: null,
      runtime: null,
      imdb_rating: null,
      rt_score: null,
      metascore: null,
      country_code: null,
      genres: ['Drama', 'Thriller'],
    })
  })

  it('descarta fichas sin título ni id válido', () => {
    expect(catalogRow(movie({ title: ' ', original_title: null }))).toBeNull()
    expect(catalogRow(movie({ tmdb_id: 0 }))).toBeNull()
    expect(catalogRow(movie({ title: '', original_title: 'Original' }))?.title).toBe('Original')
  })
})
