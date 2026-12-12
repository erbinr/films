import { describe, expect, it } from 'vitest'
import { diaryByMonth, lisbonDay, monthLabel, yearTotals } from './diary'

const row = (id: string, watched_at: string | null, created_at = '2026-01-01T00:00:00Z') => ({ id, watched_at, created_at })

describe('diaryByMonth', () => {
  it('agrupa por mes, lo más reciente primero, y usa la fecha de alta si no hay visionado', () => {
    const months = diaryByMonth(
      [row('a', '2026-11-02T20:00:00Z'), row('b', '2026-12-10T21:00:00Z'), row('c', null, '2025-12-31T23:30:00Z'), row('d', '2026-12-01T10:00:00Z')],
      '2026-12-12',
    )
    expect(months.map((month) => month.label)).toEqual(['Diciembre', 'Noviembre', 'Diciembre 2025'])
    expect(months[0].rows.map((item) => item.id)).toEqual(['b', 'd'])
  })
  it('usa el día de Lisboa', () => {
    expect(lisbonDay('2026-07-31T23:30:00Z')).toBe('2026-08-01')
    expect(monthLabel('2026-03', '2026-12-12')).toBe('Marzo')
  })
})

describe('yearTotals', () => {
  it('cuenta películas y horas del año', () => {
    expect(yearTotals([{ day: '2026-01-02', runtime: 120 }, { day: '2026-05-02', runtime: 100 }, { day: '2025-05-02', runtime: 90 }], '2026')).toEqual({ count: 2, hours: 4 })
  })
})
