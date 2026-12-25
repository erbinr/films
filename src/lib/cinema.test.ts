import { describe, expect, it } from 'vitest'
import { dayChipLabel, nextSession, sessionDays, todayLine, type CinemaSession } from './cinema'

const s = (date: string, time: string): CinemaSession => ({ date, time })

describe('sessionDays', () => {
  it('ordena días y horas', () => {
    const days = sessionDays([s('2026-12-13', '21:00'), s('2026-12-12', '20:40'), s('2026-12-12', '17:10')])
    expect(days.map(([date]) => date)).toEqual(['2026-12-12', '2026-12-13'])
    expect(days[0][1].map((item) => item.time)).toEqual(['17:10', '20:40'])
  })
})

describe('nextSession', () => {
  it('salta las de hoy que ya empezaron y las de días pasados', () => {
    const list = [s('2026-12-11', '22:00'), s('2026-12-12', '17:10'), s('2026-12-12', '20:40'), s('2026-12-13', '15:30')]
    expect(nextSession(list, '2026-12-12', '18:00')?.time).toBe('20:40')
    expect(nextSession(list, '2026-12-12', '23:00')?.date).toBe('2026-12-13')
    expect(nextSession([s('2026-12-11', '22:00')], '2026-12-12', '10:00')).toBeNull()
  })
})

describe('dayChipLabel', () => {
  it('usa Hoy, Mañana y día corto', () => {
    expect(dayChipLabel('2026-12-12', '2026-12-12')).toBe('Hoy')
    expect(dayChipLabel('2026-12-13', '2026-12-12')).toBe('Mañana')
    expect(dayChipLabel('2026-12-14', '2026-12-12')).toBe('lun 14')
    expect(dayChipLabel('2027-01-01', '2026-12-31')).toBe('Mañana')
  })
  it('desde una semana dice el mes', () => {
    expect(dayChipLabel('2026-12-31', '2026-12-25')).toBe('jue 31')
    expect(dayChipLabel('2027-01-01', '2026-12-25')).toBe('1 de enero')
    expect(dayChipLabel('2027-01-06', '2026-12-25')).toBe('6 de enero')
  })
})

describe('todayLine', () => {
  it('cuenta lo que se proyecta hoy, aunque la función ya haya empezado', () => {
    const films = [[s('2026-12-26', '11:10')], [s('2026-12-26', '21:30'), s('2026-12-27', '21:30')], [s('2026-12-27', '20:50')]]
    expect(todayLine(films, '2026-12-26')).toBe('Hoy se proyectan 2 películas.')
    expect(todayLine(films, '2026-12-27')).toBe('Hoy se proyectan 2 películas.')
    expect(todayLine([films[0]], '2026-12-26')).toBe('Hoy se proyecta 1 película.')
  })
  it('sin funciones hoy dice cuándo es lo próximo', () => {
    expect(todayLine([[s('2026-12-27', '20:50')], [s('2026-12-26', '11:10')]], '2026-12-25')).toBe('Hoy no hay funciones. Próximo día: mañana.')
    expect(todayLine([], '2026-12-25')).toBe('Hoy no hay funciones.')
  })
})
