import { describe, expect, it } from 'vitest'
import { orderOffers, watchMode } from '@/lib/providers'
import type { Availability } from '@/lib/types'

const offer = (id: string, type: Availability['type'], price: number | null): Availability => ({
  id,
  movie_id: 'm',
  provider: id,
  type,
  price_eur: price,
  url: null,
  country: 'PT',
  checked_at: '2026-12-01',
})

describe('orderOffers', () => {
  it('pone primero la suscripción y luego el alquiler más barato', () => {
    const ordered = orderOffers([offer('buy', 'buy', 9.99), offer('rent-cara', 'rent', 4.99), offer('rent-sin', 'rent', null), offer('rent', 'rent', 3.99), offer('prime', 'subscription', null)])
    expect(ordered.map((row) => row.id)).toEqual(['prime', 'rent', 'rent-cara', 'rent-sin', 'buy'])
  })
})

describe('watchMode', () => {
  const row = (type: Availability['type']) => offer(type, type, null)
  it('Ver si hay suscripción, Comprar si solo alquiler o compra', () => {
    expect(watchMode([])).toBe(null)
    expect(watchMode([row('buy'), row('rent')])).toBe('alquilar')
    expect(watchMode([row('buy')])).toBe('comprar')
    expect(watchMode([row('buy'), row('subscription')])).toBe('ver')
  })
})
