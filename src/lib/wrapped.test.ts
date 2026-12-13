import { describe, expect, it } from 'vitest'
import {
  busiestMonth,
  dayLabel,
  favoriteScore,
  hoursEquivalences,
  hoursLine,
  parseWrapped,
  pickHoursEquivalence,
  sortFavorites,
} from './wrapped'

describe('parseWrapped', () => {
  it('lee el jsonb de films_wrapped, separa casa y cine y descarta lo roto', () => {
    const wrapped = parseWrapped(
      {
        movies: 5,
        home_movies: 3,
        cinema_movies: 2,
        minutes: 600,
        cinema_visits: 2,
        together_views: 2,
        top_genres: [
          { genre: 'Drama', movies: 4, avg_rating: 7.2 },
          { genre: 'Sci-Fi', movies: 2, avg_rating: 9.5 },
          { genre: '', movies: 1 },
        ],
        top_directors: [{ director: 'Denis Villeneuve', movies: 2, avg_rating: 9.0 }],
        top_rated: [
          { movie_id: 'b', rating: 8.5 },
          { movie_id: 'a', rating: 9.5 },
        ],
        by_month: [
          { month: 3, views: 1 },
          { month: 13, views: 9 },
        ],
        first: { movie_id: 'a', date: '2026-01-03' },
        last: null,
      },
      2026,
    )
    expect(wrapped.movies).toBe(5)
    expect(wrapped.homeMovies).toBe(3)
    expect(wrapped.cinemaMovies).toBe(2)
    // Prioriza puntuación sobre cantidad bruta
    expect(wrapped.genres[0]).toEqual({ genre: 'Sci-Fi', movies: 2, avgRating: 9.5 })
    expect(wrapped.genres[1]).toEqual({ genre: 'Drama', movies: 4, avgRating: 7.2 })
    expect(wrapped.topRated).toEqual([
      { movieId: 'a', rating: 9.5 },
      { movieId: 'b', rating: 8.5 },
    ])
    expect(wrapped.byMonth).toEqual([{ month: 3, views: 1 }])
    expect(wrapped.first).toEqual({ movieId: 'a', date: '2026-01-03' })
    expect(wrapped.last).toBeNull()
    expect(parseWrapped(null, 2026).movies).toBe(0)
  })

  it('infiere homeMovies si el RPC viejo no lo incluye', () => {
    const wrapped = parseWrapped({ movies: 7, cinema_movies: 2 }, 2026)
    expect(wrapped.homeMovies).toBe(5)
    expect(wrapped.cinemaMovies).toBe(2)
  })
})

describe('favoritos por puntuación y cantidad', () => {
  it('prioriza puntuación pero premia repetición en notas cercanas', () => {
    const ranked = sortFavorites(
      [
        { name: 'Mucho pero regular', movies: 6, avgRating: 7.0 },
        { name: 'Una joya', movies: 1, avgRating: 9.5 },
        { name: 'Tres joyas', movies: 3, avgRating: 9.2 },
        { name: 'Sin nota', movies: 5, avgRating: null },
      ],
      (item) => item.name,
    )
    expect(ranked.map((item) => item.name)).toEqual(['Tres joyas', 'Una joya', 'Mucho pero regular', 'Sin nota'])
    expect(favoriteScore(1, null)).toBe(-1)
  })
})

describe('textos y equivalencias', () => {
  it('mes con más películas, fechas y horas', () => {
    expect(busiestMonth([{ month: 2, views: 1 }, { month: 8, views: 4 }])).toBe(8)
    expect(busiestMonth([])).toBeNull()
    expect(dayLabel('2026-01-03')).toBe('3 de enero')
    expect(hoursLine(71 * 60)).toBe('71 horas: casi 3 días con las luces apagadas.')
    expect(hoursLine(150)).toBe('3 horas con las luces apagadas.')
    expect(hoursLine(30 * 60)).toBe('30 horas: más de un día con las luces apagadas.')
  })

  it('ofrece varias equivalencias según la duración y varía con la semilla', () => {
    const short = hoursEquivalences(180)
    const medium = hoursEquivalences(1500)
    const long = hoursEquivalences(4500)
    expect(short.length).toBeGreaterThanOrEqual(3)
    expect(medium.length).toBeGreaterThanOrEqual(3)
    expect(long.length).toBeGreaterThanOrEqual(3)
    expect(pickHoursEquivalence(1500, 0)).not.toBe(pickHoursEquivalence(1500, 1))
  })
})
