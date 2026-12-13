import { describe, expect, it } from 'vitest'
import { PAGE_SIZE, fetchAllPages } from './paging'

/** Simula supabase-js con max-rows de 1.000: .range(from, to) inclusivo, recortado por el servidor. */
function table(n: number) {
  const rows = Array.from({ length: n }, (_, i) => ({ id: i }))
  const ranges: Array<[number, number]> = []
  const fetchPage = async (from: number, to: number) => {
    ranges.push([from, to])
    return { data: rows.slice(from, Math.min(to + 1, from + 1000)), error: null }
  }
  return { fetchPage, ranges }
}

describe('fetchAllPages', () => {
  it('trae más de 1.000 filas en bloques de 1.000 con .range()', async () => {
    const { fetchPage, ranges } = table(2501)
    const { data, error } = await fetchAllPages(fetchPage)
    expect(error).toBeNull()
    expect(data).toHaveLength(2501)
    expect(data?.at(-1)).toEqual({ id: 2500 })
    expect(ranges).toEqual([
      [0, 999],
      [1000, 1999],
      [2000, 2999],
    ])
  })

  it('con un múltiplo exacto pide un bloque más, que viene vacío', async () => {
    const { fetchPage, ranges } = table(PAGE_SIZE)
    expect((await fetchAllPages(fetchPage)).data).toHaveLength(1000)
    expect(ranges).toHaveLength(2)
  })

  it('con menos de 1.000 basta un bloque', async () => {
    const { fetchPage, ranges } = table(12)
    expect((await fetchAllPages(fetchPage)).data).toHaveLength(12)
    expect(ranges).toHaveLength(1)
  })

  it('devuelve el error del bloque que falla', async () => {
    const failure = { message: 'caído' }
    const result = await fetchAllPages(async (from) =>
      from === 0 ? { data: Array.from({ length: 1000 }, (_, i) => i), error: null } : { data: null, error: failure },
    )
    expect(result).toEqual({ data: null, error: failure })
  })
})
