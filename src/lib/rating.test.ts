import { describe, expect, it } from 'vitest'
import { asRating, clampRating } from './rating'

describe('clampRating', () => {
  it('redondea a medios puntos entre 1 y 10', () => {
    expect(clampRating(7.5)).toBe(7.5)
    expect(clampRating(7.3)).toBe(7.5)
    expect(clampRating(7.2)).toBe(7)
    expect(clampRating(0)).toBe(1)
    expect(clampRating(11)).toBe(10)
    expect(clampRating(Number.NaN)).toBe(7)
  })
})

describe('asRating', () => {
  it('acepta texto o número de la base', () => {
    expect(asRating('8.0')).toBe(8)
    expect(asRating(6.5)).toBe(6.5)
    expect(asRating(null)).toBeNull()
    expect(asRating('x')).toBeNull()
  })
})
