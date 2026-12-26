import { describe, expect, it } from 'vitest'
import { isHatSeason, isSnowSeason, seasonShow } from './season'

describe('isSnowSeason', () => {
  it('cubre del 24 de noviembre al 5 de enero', () => {
    expect(isSnowSeason('2026-11-23')).toBe(false)
    expect(isSnowSeason('2026-11-24')).toBe(true)
    expect(isSnowSeason('2026-12-31')).toBe(true)
    expect(isSnowSeason('2027-01-05')).toBe(true)
    expect(isSnowSeason('2027-01-06')).toBe(false)
    expect(isSnowSeason('2026-07-15')).toBe(false)
  })
})

describe('isHatSeason', () => {
  it('solo en diciembre', () => {
    expect(isHatSeason('2026-11-30')).toBe(false)
    expect(isHatSeason('2026-12-01')).toBe(true)
    expect(isHatSeason('2026-12-31')).toBe(true)
    expect(isHatSeason('2027-01-01')).toBe(false)
  })
})

describe('seasonShow', () => {
  it('Santa con la nieve, y fuegos del 26 al 31 de diciembre', () => {
    const shows = ['2026-11-23', '2026-11-24', '2026-12-25', '2026-12-26', '2026-12-31', '2027-01-01', '2027-01-05', '2027-01-06'].map(seasonShow)
    expect(shows).toEqual([null, 'santa', 'santa', 'fireworks', 'fireworks', 'santa', 'santa', null])
  })
})
