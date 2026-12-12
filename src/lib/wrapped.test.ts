import { describe, expect, it } from 'vitest'
import { busiestMonth, dayLabel, hoursLine, parseWrapped } from './wrapped'

describe('parseWrapped', () => {
  it('lee el jsonb de films_wrapped y descarta lo roto', () => {
    const wrapped = parseWrapped(
      {
        movies: 3,
        minutes: 400,
        cinema_visits: 1,
        together_views: 2,
        top_genres: [{ genre: 'Drama', movies: 2 }, { genre: '', movies: 1 }],
        top_directors: [{ director: 'Denis Villeneuve', movies: 2 }],
        by_month: [{ month: 3, views: 1 }, { month: 13, views: 9 }],
        first: { movie_id: 'a', date: '2026-01-03' },
        last: null,
      },
      2026,
    )
    expect(wrapped.genres).toEqual([{ genre: 'Drama', movies: 2 }])
    expect(wrapped.byMonth).toEqual([{ month: 3, views: 1 }])
    expect(wrapped.first).toEqual({ movieId: 'a', date: '2026-01-03' })
    expect(wrapped.last).toBeNull()
    expect(parseWrapped(null, 2026).movies).toBe(0)
  })
})

describe('textos', () => {
  it('mes con más películas, fechas y horas', () => {
    expect(busiestMonth([{ month: 2, views: 1 }, { month: 8, views: 4 }])).toBe(8)
    expect(busiestMonth([])).toBeNull()
    expect(dayLabel('2026-01-03')).toBe('3 de enero')
    expect(hoursLine(71 * 60)).toBe('71 horas: casi 3 días con las luces apagadas.')
    expect(hoursLine(150)).toBe('3 horas con las luces apagadas.')
    expect(hoursLine(30 * 60)).toBe('30 horas: más de un día con las luces apagadas.')
  })
})
