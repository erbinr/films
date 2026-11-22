import { describe, expect, it } from 'vitest'
import { pickShowDays, sessionDayLabel } from '@/lib/dates'

describe('sessionDayLabel', () => {
  it('dice hoy, mañana y el día siguiente', () => {
    expect(sessionDayLabel('2026-11-14', '2026-11-14')).toBe('Hoy')
    expect(sessionDayLabel('2026-11-15', '2026-11-14')).toBe('Mañana')
    expect(sessionDayLabel('2026-11-16', '2026-11-14')).toMatch(/16/)
  })

  it('enseña hoy, o el siguiente día con sesiones', () => {
    const days: Array<[string, string]> = [
      ['2026-11-16', 'lunes'],
      ['2026-11-14', 'hoy'],
      ['2026-11-15', 'mañana'],
    ]
    expect(pickShowDays(days, '2026-11-14').primary?.[0]).toBe('2026-11-14')
    expect(pickShowDays(days, '2026-11-14').rest.map(([date]) => date)).toEqual(['2026-11-15', '2026-11-16'])
    expect(pickShowDays([['2026-11-18', 'x']], '2026-11-14').primary?.[0]).toBe('2026-11-18')
  })
})
