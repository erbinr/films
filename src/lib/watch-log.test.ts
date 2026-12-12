import { describe, expect, it } from 'vitest'
import { buildWatchLog, clampDay, enqueueWatch, formatWatchDay, isDay, watchedAtFor } from './watch-log'

describe('watch log', () => {
  it('valida días reales', () => {
    expect(isDay('2026-12-12')).toBe(true)
    expect(isDay('2026-02-30')).toBe(false)
    expect(isDay('12/12/2026')).toBe(false)
  })

  it('no deja apuntar en el futuro', () => {
    expect(clampDay('2026-12-20', '2026-12-12')).toBe('2026-12-12')
    expect(clampDay('2026-12-01', '2026-12-12')).toBe('2026-12-01')
    expect(clampDay('basura', '2026-12-12')).toBe('2026-12-12')
  })

  it('usa la hora real hoy y mediodía otro día', () => {
    const now = new Date('2026-12-12T21:30:00Z')
    expect(watchedAtFor('2026-12-12', '2026-12-12', now)).toBe('2026-12-12T21:30:00.000Z')
    expect(watchedAtFor('2026-12-03', '2026-12-12', now)).toBe('2026-12-03T12:00:00.000Z')
  })

  it('crea sesión solo si hay acompañantes, sin repetir ni incluirse', () => {
    let n = 0
    const newId = () => `id-${++n}`
    const solo = buildWatchLog({ userId: 'a', movieId: 'm', plan: { watchedOn: '2026-12-12' }, members: [], today: '2026-12-12', newId })
    expect(solo.sessionId).toBeNull()
    expect(solo.venue).toBe('home')
    expect(solo.cinemaName).toBeNull()
    const together = buildWatchLog({
      userId: 'a',
      movieId: 'm',
      plan: { watchedOn: '2026-12-12', venue: 'cinema', cinemaName: ' NOS Forum Madeira ' },
      members: ['b', 'b', 'a'],
      today: '2026-12-12',
      newId,
    })
    expect(together.members).toEqual(['b'])
    expect(together.sessionId).not.toBeNull()
    expect(together.cinemaName).toBe('NOS Forum Madeira')
  })

  it('no guarda cine si es en casa', () => {
    const log = buildWatchLog({ userId: 'a', movieId: 'm', plan: { watchedOn: '2026-12-12', cinemaName: 'X' }, members: [], today: '2026-12-12' })
    expect(log.cinemaName).toBeNull()
  })

  it('la cola no pisa visionados distintos de la misma película', () => {
    const base = buildWatchLog({ userId: 'a', movieId: 'm', plan: { watchedOn: '2026-12-12' }, members: [], today: '2026-12-12' })
    const other = { ...base, id: 'otro' }
    expect(enqueueWatch(enqueueWatch([], base), other)).toHaveLength(2)
    expect(enqueueWatch([base], base)).toHaveLength(1)
  })

  it('describe el día', () => {
    expect(formatWatchDay('2026-12-12', '2026-12-12')).toBe('hoy')
    expect(formatWatchDay('2026-12-11', '2026-12-12')).toBe('ayer')
    expect(formatWatchDay('2026-12-03', '2026-12-12')).toBe('el 3 dic')
    expect(formatWatchDay('2025-12-03', '2026-12-12')).toContain('2025')
  })
})
