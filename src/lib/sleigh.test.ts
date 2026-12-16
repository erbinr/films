import { describe, expect, it } from 'vitest'
import { planSleighPass, SLEIGH_MAX_GAP_MS, SLEIGH_MIN_GAP_MS } from './sleigh'

const fixed = (...values: number[]) => {
  let index = 0
  return () => values[index++ % values.length]
}

describe('planSleighPass', () => {
  it('espera entre 5 s y 1 min', () => {
    expect(planSleighPass(fixed(0)).gapMs).toBe(SLEIGH_MIN_GAP_MS)
    expect(planSleighPass(fixed(0.999999)).gapMs).toBe(SLEIGH_MAX_GAP_MS)
  })

  it('elige altura y dirección al azar dentro de la zona libre', () => {
    const low = planSleighPass(fixed(0.5, 0, 0.2, 0))
    expect(low.topPct).toBe(8)
    expect(low.direction).toBe('ltr')
    const high = planSleighPass(fixed(0.5, 0.999999, 0.8, 0.999999))
    expect(high.topPct).toBe(62)
    expect(high.direction).toBe('rtl')
    expect(high.durationMs).toBe(10_000)
  })

  it('siempre queda dentro de los límites', () => {
    for (let i = 0; i < 500; i++) {
      const pass = planSleighPass()
      expect(pass.gapMs).toBeGreaterThanOrEqual(SLEIGH_MIN_GAP_MS)
      expect(pass.gapMs).toBeLessThanOrEqual(SLEIGH_MAX_GAP_MS)
      expect(pass.topPct).toBeGreaterThanOrEqual(8)
      expect(pass.topPct).toBeLessThanOrEqual(62)
      expect(pass.durationMs).toBeGreaterThanOrEqual(7_000)
      expect(pass.durationMs).toBeLessThanOrEqual(10_000)
    }
  })
})
