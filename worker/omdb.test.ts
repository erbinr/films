import { describe, expect, it } from 'vitest'
import { hasScores, omdbLookups, parseOmdbBody } from './omdb'

describe('omdbLookups', () => {
  it('usa el id de IMDb cuando lo hay y no busca por título', () => {
    expect(
      omdbLookups({
        imdb_id: 'tt21357150',
        title: 'Avengers: Doomsday',
        original_title: 'Avengers: Doomsday',
        year: 2026,
      }),
    ).toEqual([{ imdbId: 'tt21357150' }])
  })

  it('si no hay id, prueba título y año y también el título original', () => {
    expect(
      omdbLookups({
        imdb_id: null,
        title: 'Como Roubar Um Banco',
        original_title: 'How to Rob a Bank',
        year: 2026,
      }),
    ).toEqual([
      { title: 'Como Roubar Um Banco', year: 2026 },
      { title: 'How to Rob a Bank', year: 2026 },
    ])
  })

  it('no repite el título original si es el mismo', () => {
    expect(
      omdbLookups({
        imdb_id: null,
        title: 'The Weight',
        original_title: 'The Weight',
        year: 2026,
      }),
    ).toEqual([{ title: 'The Weight', year: 2026 }])
  })
})

describe('parseOmdbBody', () => {
  it('lee IMDb y RT del array Ratings', () => {
    expect(
      parseOmdbBody({
        Response: 'True',
        imdbID: 'tt2321555',
        imdbRating: '6.7',
        Ratings: [
          { Source: 'Internet Movie Database', Value: '6.7/10' },
          { Source: 'Rotten Tomatoes', Value: '81%' },
        ],
      }),
    ).toEqual({ imdb: 6.7, rt: 81, metascore: null, imdb_id: 'tt2321555' })
  })

  it('lee el Metascore y descarta N/A o valores fuera de rango', () => {
    expect(parseOmdbBody({ Response: 'True', imdbRating: 'N/A', Metascore: '74' }).metascore).toBe(74)
    expect(parseOmdbBody({ Response: 'True', Metascore: 'N/A' }).metascore).toBeNull()
    expect(parseOmdbBody({ Response: 'True', Metascore: '140' }).metascore).toBeNull()
  })

  it('devuelve vacío si OMDb no encuentra la película', () => {
    expect(parseOmdbBody({ Response: 'False' })).toEqual({ imdb: null, rt: null, metascore: null, imdb_id: null })
  })
})

describe('hasScores', () => {
  it('es verdadero con IMDb o con RT', () => {
    expect(hasScores({ imdb_rating: 7.9, rt_score: null })).toBe(true)
    expect(hasScores({ imdb_rating: null, rt_score: 92 })).toBe(true)
    expect(hasScores({ imdb_rating: null, rt_score: null })).toBe(false)
  })
})
