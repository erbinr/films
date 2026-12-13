import { describe, expect, it, vi } from 'vitest'
import { Budget, BudgetExhaustedError, countedFetch, RateLimitedError, retryWaitMs } from './budget'

const ok = () => new Response('{}', { status: 200 })
const limited = (retryAfter?: string, status = 429) =>
  new Response('slow down', { status, headers: retryAfter == null ? {} : { 'Retry-After': retryAfter } })

describe('Budget', () => {
  it('cuenta cada llamada y corta antes de pasar del objetivo', () => {
    const budget = new Budget({ limit: 50, target: 3 })
    budget.spend()
    budget.spend()
    budget.spend()
    expect(budget.used).toBe(3)
    expect(() => budget.spend()).toThrow(BudgetExhaustedError)
    expect(budget.used).toBe(3)
  })

  it('no reserva una película si no queda sitio para ella y para las escrituras', () => {
    const budget = new Budget({ limit: 50, target: 10 })
    const writes = budget.reserve(6, { hard: true })
    expect(writes).not.toBeNull()
    expect(budget.reserve(2)).not.toBeNull()
    expect(budget.reserve(2)).not.toBeNull()
    expect(budget.reserve(2)).toBeNull() // 6 + 2 + 2 = 10: no cabe otra
  })

  it('lo no gastado de una reserva vuelve al presupuesto', () => {
    const budget = new Budget({ limit: 50, target: 4 })
    const movie = budget.reserve(4)
    movie?.spend()
    expect(budget.free).toBe(0)
    movie?.release()
    expect(budget.used).toBe(1)
    expect(budget.free).toBe(3)
  })

  it('una reserva agotada tira del margen libre; una de escrituras puede llegar al límite duro pero no pasarlo', () => {
    const budget = new Budget({ limit: 5, target: 3 })
    const movie = budget.reserve(1)
    movie?.spend()
    movie?.spend() // del margen libre
    movie?.spend()
    expect(() => movie?.spend()).toThrow(BudgetExhaustedError)
    const writes = budget.reserve(0, { hard: true })
    writes?.spend()
    writes?.spend()
    expect(budget.used).toBe(5)
    expect(() => writes?.spend()).toThrow(BudgetExhaustedError)
  })
})

describe('countedFetch', () => {
  it('una respuesta normal gasta 1', async () => {
    const budget = new Budget()
    const fetcher = vi.fn(async () => ok())
    await countedFetch(budget, 'https://api.themoviedb.org/3/movie/1', undefined, { fetcher })
    expect(budget.used).toBe(1)
  })

  it('429 con Retry-After corto: espera lo pedido, reintenta una vez y el reintento también cuenta', async () => {
    const budget = new Budget()
    const sleep = vi.fn(async () => undefined)
    const fetcher = vi.fn().mockResolvedValueOnce(limited('2')).mockResolvedValueOnce(ok())
    const response = await countedFetch(budget, 'https://api.themoviedb.org/3/movie/1', undefined, { fetcher, sleep })
    expect(response.status).toBe(200)
    expect(sleep).toHaveBeenCalledWith(2000)
    expect(budget.used).toBe(2)
  })

  it('Retry-After de más de 5 s: no espera y corta', async () => {
    const budget = new Budget()
    const sleep = vi.fn(async () => undefined)
    const fetcher = vi.fn(async () => limited('30'))
    await expect(countedFetch(budget, 'https://api.themoviedb.org/3/x', undefined, { fetcher, sleep })).rejects.toBeInstanceOf(RateLimitedError)
    expect(sleep).not.toHaveBeenCalled()
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('como mucho un reintento: si vuelve a fallar (5xx), corta', async () => {
    const budget = new Budget()
    const fetcher = vi.fn(async () => limited(undefined, 503))
    await expect(countedFetch(budget, 'https://www.omdbapi.com/', undefined, { fetcher, sleep: async () => undefined })).rejects.toBeInstanceOf(
      RateLimitedError,
    )
    expect(fetcher).toHaveBeenCalledTimes(2)
    expect(budget.used).toBe(2)
  })

  it('no reintenta si el reintento no cabe en el presupuesto', async () => {
    const budget = new Budget({ target: 1 })
    const fetcher = vi.fn(async () => limited('1'))
    await expect(countedFetch(budget, 'https://api.themoviedb.org/3/x', undefined, { fetcher, sleep: async () => undefined })).rejects.toBeInstanceOf(
      BudgetExhaustedError,
    )
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('sin presupuesto ni siquiera hace la petición', async () => {
    const budget = new Budget({ target: 0 })
    const fetcher = vi.fn(async () => ok())
    await expect(countedFetch(budget, 'https://x.test/', undefined, { fetcher })).rejects.toBeInstanceOf(BudgetExhaustedError)
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('Retry-After en segundos o como fecha HTTP', () => {
    expect(retryWaitMs('3')).toBe(3000)
    expect(retryWaitMs(null)).toBe(1000)
    expect(retryWaitMs('Sat, 12 Dec 2026 21:00:04 GMT', Date.parse('2026-12-12T21:00:00Z'))).toBe(4000)
    expect(retryWaitMs('pronto')).toBeNull()
  })
})
