import { describe, expect, it } from 'vitest'
import { dayChipLabel, nextSession, roomLine, sessionDays, versionLabel, type CinemaSession } from './cinema'

const s = (date: string, time: string, extra: Partial<CinemaSession> = {}): CinemaSession => ({
  date,
  time,
  version: 'VO',
  format: '2D',
  room: 'Sala 1',
  ...extra,
})

describe('versionLabel', () => {
  it('distingue VO de doblada', () => {
    expect(versionLabel('VO')).toEqual({ text: 'VO', original: true })
    expect(versionLabel('VP')).toEqual({ text: 'Doblada', original: false })
    expect(versionLabel('dob')).toEqual({ text: 'Doblada', original: false })
    expect(versionLabel(null)).toBeNull()
    expect(versionLabel('IMAX')).toEqual({ text: 'IMAX', original: false })
  })
})

describe('roomLine', () => {
  it('une sala y formato', () => {
    expect(roomLine({ room: 'Sala 3', format: '3D' })).toBe('Sala 3 · 3D')
    expect(roomLine({ room: '4', format: null })).toBe('Sala 4')
    expect(roomLine({ room: null, format: '2D' })).toBe('2D')
  })
})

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
})
