import { describe, expect, it } from 'vitest'
import { chosenEntries, companionsFor, randomDayInYear, reviewCandidates } from './watch-review'
import type { UserStatus } from './types'

function status(movie: string, user = 'me', state: UserStatus['status'] = 'watched', at = '2026-11-20T10:00:00Z'): UserStatus {
  return { id: `${user}-${movie}`, user_id: user, movie_id: movie, status: state, rating: null, watched_at: at, created_at: at }
}

describe('reviewCandidates', () => {
  it('deja las vistas propias que no están en el diario, las más recientes primero', () => {
    const rows = [
      status('a', 'me', 'watched', '2026-03-01T00:00:00Z'),
      status('b', 'me', 'watched', '2026-11-01T00:00:00Z'),
      status('c', 'me', 'watchlist'),
      status('d', 'otra'),
      status('e'),
    ]
    const diary = [
      { userId: 'me', movieId: 'e' },
      { userId: 'otra', movieId: 'a' },
    ]
    expect(reviewCandidates(rows, diary, 'me').map((row) => row.movie_id)).toEqual(['b', 'a'])
  })
})

describe('randomDayInYear', () => {
  it('siempre da el mismo día para la misma película y año', () => {
    expect(randomDayInYear('peli-1', 2026, '2026-12-13')).toBe(randomDayInYear('peli-1', 2026, '2026-12-13'))
  })

  it('cae entre el 1 de enero y hoy', () => {
    for (let index = 0; index < 200; index += 1) {
      const day = randomDayInYear(`peli-${index}`, 2026, '2026-03-05')
      expect(day >= '2026-01-01' && day <= '2026-03-05').toBe(true)
    }
  })

  it('con un año pasado usa el año entero y el 1 de enero si hoy es ese día', () => {
    const day = randomDayInYear('x', 2025, '2026-06-01')
    expect(day.startsWith('2025-')).toBe(true)
    expect(randomDayInYear('x', 2026, '2026-01-01')).toBe('2026-01-01')
  })

  it('reparte las fechas por el año', () => {
    const months = new Set(Array.from({ length: 60 }, (_, index) => randomDayInYear(`m${index}`, 2026, '2026-12-13').slice(5, 7)))
    expect(months.size).toBeGreaterThan(8)
  })
})

describe('companionsFor', () => {
  it('solo apunta a quien también la vio y aún no la tiene en el diario', () => {
    const partner = [status('a', 'vane'), status('b', 'vane'), status('c', 'vane', 'watchlist')]
    const diary = [{ userId: 'vane', movieId: 'b' }]
    expect(companionsFor('a', ['vane'], partner, diary)).toEqual(['vane'])
    expect(companionsFor('b', ['vane'], partner, diary)).toEqual([])
    expect(companionsFor('c', ['vane'], partner, diary)).toEqual([])
  })
})

describe('chosenEntries', () => {
  it('descarta las no vistas este año y los días fuera del año o en el futuro', () => {
    expect(
      chosenEntries(
        {
          a: { venue: 'home', day: '2026-04-02' },
          b: null,
          c: { venue: 'cinema', day: '2025-12-31' },
          d: { venue: 'home', day: '2026-12-20' },
          e: { venue: 'cinema', day: '2026-12-13' },
        },
        2026,
        '2026-12-13',
      ),
    ).toEqual([
      { movieId: 'a', venue: 'home', day: '2026-04-02' },
      { movieId: 'e', venue: 'cinema', day: '2026-12-13' },
    ])
  })
})
