import { describe, expect, it } from 'vitest'
import { flicker, FIREWORKS_MAX_GAP_MS, FIREWORKS_MIN_GAP_MS, planFireworks, RISE_S, sparkOffset } from './fireworks'

describe('planFireworks', () => {
  it('lanza de 5 a 8 cohetes, dentro de la pantalla y uno tras otro', () => {
    for (let round = 0; round < 200; round++) {
      const show = planFireworks()
      expect(show.gapMs).toBeGreaterThanOrEqual(FIREWORKS_MIN_GAP_MS)
      expect(show.gapMs).toBeLessThanOrEqual(FIREWORKS_MAX_GAP_MS)
      expect(show.fireworks.length).toBeGreaterThanOrEqual(5)
      expect(show.fireworks.length).toBeLessThanOrEqual(8)
      show.fireworks.forEach((item, index) => {
        expect(item.x).toBeGreaterThan(0)
        expect(item.x).toBeLessThan(1)
        expect(item.y).toBeGreaterThan(0)
        expect(item.y).toBeLessThanOrEqual(0.5)
        if (index > 0) expect(item.launch).toBeGreaterThan(show.fireworks[index - 1].launch)
        for (const spark of item.sparks) expect(item.launch + RISE_S + spark.life).toBeLessThanOrEqual(show.duration)
      })
    }
  })

  it('aguanta los extremos del azar', () => {
    expect(planFireworks(() => 0).fireworks).toHaveLength(5)
    expect(planFireworks(() => 0.999999).fireworks).toHaveLength(8)
  })
})

describe('sparkOffset', () => {
  it('sale del centro, frena y acaba cayendo', () => {
    const spark = { vx: 1, vy: 0 }
    expect(sparkOffset(spark, 0, 'peony')).toEqual({ x: 0, y: 0 })
    const [a, b, c] = [0.3, 0.6, 0.9].map((t) => sparkOffset(spark, t, 'peony'))
    expect(b.x - a.x).toBeGreaterThan(c.x - b.x)
    expect(c.y - b.y).toBeGreaterThan(b.y - a.y)
  })

  it('el sauce cae más que los demás', () => {
    const still = { vx: 0, vy: 0 }
    expect(sparkOffset(still, 2, 'willow').y).toBeGreaterThan(sparkOffset(still, 2, 'peony').y)
  })
})

describe('flicker', () => {
  it('es fijo y está entre 0 y 1', () => {
    for (let index = 0; index < 100; index++) {
      const value = flicker(index, 7)
      expect(value).toBe(flicker(index, 7))
      expect(value).toBeGreaterThanOrEqual(0)
      expect(value).toBeLessThan(1)
    }
  })
})
