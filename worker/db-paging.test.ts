import { afterEach, describe, expect, it, vi } from 'vitest'
import { Budget } from './cinema-sync'
import { catalogLookup } from './cinema'
import {
  REST_PAGE_SIZE,
  countCastCoverage,
  listCatalogForRegion,
  parseContentRangeTotal,
  readCatalogRatings,
  restAll,
  type FilmsEnv,
} from './db'

const env: FilmsEnv = { SUPABASE_URL: 'https://db.test', SUPABASE_SERVICE_ROLE_KEY: 'service' }

type Handler = (url: URL, init: RequestInit) => Response
function stubFetch(handler: Handler) {
  const calls: URL[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, init: RequestInit) => {
      const url = new URL(input)
      calls.push(url)
      return handler(url, init)
    }),
  )
  return calls
}

/** Simula PostgREST: corta cada respuesta a max-rows y respeta limit/offset. */
function pagedTable<T>(rows: T[], maxRows = REST_PAGE_SIZE): Handler {
  return (url) => {
    const offset = Number(url.searchParams.get('offset') ?? 0)
    const limit = Math.min(Number(url.searchParams.get('limit') ?? maxRows), maxRows)
    return Response.json(rows.slice(offset, offset + limit))
  }
}

const movies = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ id: `m${String(i).padStart(5, '0')}`, tmdb_id: i + 1, title: `Peli ${i + 1}`, watch_providers: null }))

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('restAll', () => {
  it('lee más de 1.000 filas en páginas de 1.000 ordenadas por id', async () => {
    const calls = stubFetch(pagedTable(movies(2345)))
    const rows = await restAll<{ id: string }>(env, 'films_movies?select=id')
    expect(rows).toHaveLength(2345)
    expect(new Set(rows.map((row) => row.id)).size).toBe(2345)
    expect(calls).toHaveLength(3)
    expect(calls.map((url) => url.searchParams.get('offset'))).toEqual(['0', '1000', '2000'])
    for (const url of calls) {
      expect(url.searchParams.get('order')).toBe('id')
      expect(url.searchParams.get('limit')).toBe('1000')
    }
  })

  it('con un múltiplo exacto de 1.000 pide una página más y para al venir vacía', async () => {
    const calls = stubFetch(pagedTable(movies(2000)))
    expect(await restAll(env, 'films_movies?select=id')).toHaveLength(2000)
    expect(calls).toHaveLength(3)
  })

  it('con pocas filas hace una sola petición', async () => {
    const calls = stubFetch(pagedTable(movies(3)))
    expect(await restAll(env, 'films_movies?select=id')).toHaveLength(3)
    expect(calls).toHaveLength(1)
  })

  it('no acepta rutas que ya traen order, limit u offset', async () => {
    stubFetch(pagedTable([]))
    await expect(restAll(env, 'films_movies?select=id&limit=500')).rejects.toThrow()
  })

  it('si una página falla, falla entera', async () => {
    let n = 0
    stubFetch((url) => (n++ === 0 ? pagedTable(movies(1500))(url, {}) : new Response('caído', { status: 500 })))
    await expect(restAll(env, 'films_movies?select=id')).rejects.toThrow('Supabase 500')
  })
})

describe('listCatalogForRegion', () => {
  it('devuelve todo el catálogo aunque pase de 1.000 películas', async () => {
    const calls = stubFetch(pagedTable(movies(1001)))
    const rows = await listCatalogForRegion(env)
    expect(rows).toHaveLength(1001)
    expect(rows[1000]).toMatchObject({ tmdb_id: 1001, title: 'Peli 1001' })
    expect(calls[0]?.searchParams.get('tmdb_id')).toBe('not.is.null')
  })
})

describe('countCastCoverage', () => {
  it('cuenta con Prefer: count=exact sin traer filas', async () => {
    const prefers: Array<string | null> = []
    const calls = stubFetch((url, init) => {
      prefers.push(new Headers(init.headers).get('Prefer'))
      const missing = url.searchParams.get('main_cast') === 'is.null'
      return new Response('[]', { status: 200, headers: { 'Content-Range': missing ? '*/412' : '*/1873' } })
    })
    expect(await countCastCoverage(env)).toEqual({ total: 1873, with_cast: 1461, missing: 412 })
    expect(prefers).toEqual(['count=exact', 'count=exact'])
    for (const url of calls) expect(url.searchParams.get('limit')).toBe('0')
  })

  it('falla si Supabase no devuelve el total', async () => {
    stubFetch(() => Response.json([]))
    await expect(countCastCoverage(env)).rejects.toThrow('Content-Range')
  })
})

describe('parseContentRangeTotal', () => {
  it('lee el total con y sin rango', () => {
    expect(parseContentRangeTotal('0-999/3573')).toBe(3573)
    expect(parseContentRangeTotal('*/0')).toBe(0)
    expect(parseContentRangeTotal('0-24/*')).toBeNull()
    expect(parseContentRangeTotal(null)).toBeNull()
  })
})

describe('readCatalogRatings', () => {
  it('filtra por tmdb_id=in.(…) solo las del cartel', async () => {
    const calls = stubFetch(() =>
      Response.json([{ tmdb_id: 7, imdb_id: 'tt0000007', imdb_rating: '7.4', rt_score: 88, metascore: 70, overview: ' Sinopsis ', genres: ['Drama'] }]),
    )
    const found = await readCatalogRatings(env, [7, 9, 7])
    expect(calls[0]?.searchParams.get('tmdb_id')).toBe('in.(7,9)')
    expect(calls[0]?.searchParams.has('limit')).toBe(false)
    expect(found.get(7)).toEqual({ imdb_id: 'tt0000007', imdb_rating: 7.4, rt_score: 88, metascore: 70, overview: 'Sinopsis', genres: ['Drama'] })
  })

  it('sin ids no consulta nada', async () => {
    const calls = stubFetch(() => Response.json([]))
    expect((await readCatalogRatings(env, [])).size).toBe(0)
    expect(calls).toHaveLength(0)
  })
})

describe('catalogLookup', () => {
  const cinemaEnv = { ...env, TMDB_READ_TOKEN: 't' }
  const row = (tmdb_id: number) => ({ tmdb_id, imdb_id: null, imdb_rating: 7, rt_score: null, metascore: null, overview: null, genres: [] })

  it('una consulta para todo el cartel, compartida, y otra solo para una peli nueva', async () => {
    const calls = stubFetch((url) => {
      const ids = (url.searchParams.get('tmdb_id') ?? '').replace(/^in\.\(|\)$/g, '').split(',').map(Number)
      return Response.json(ids.map(row))
    })
    const budget = new Budget(10)
    const lookup = catalogLookup(cinemaEnv, budget, [1, 2, 3])
    expect(await lookup(2)).toMatchObject({ imdb_rating: 7 })
    expect(await lookup(3)).toBeDefined()
    expect(await lookup(1)).toBeDefined()
    expect(calls).toHaveLength(1)
    expect(calls[0]?.searchParams.get('tmdb_id')).toBe('in.(2,1,3)')
    await lookup(99)
    expect(calls).toHaveLength(2)
    expect(calls[1]?.searchParams.get('tmdb_id')).toBe('in.(99)')
    expect(budget.used).toBe(2)
  })

  it('sin presupuesto no consulta', async () => {
    const calls = stubFetch(() => Response.json([]))
    await expect(catalogLookup(cinemaEnv, new Budget(0), [1])(1)).rejects.toThrow('presupuesto')
    expect(calls).toHaveLength(0)
  })
})
