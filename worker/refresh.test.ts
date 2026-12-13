import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Budget } from './budget'
import { acquireRefreshLock, realHandlers, releaseRefreshLock } from './dispatch'
import { fillCountryMetascore, ingestMovies, refreshStale } from './ingest'

// Backend falso: TMDB, OMDb y PostgREST en memoria, contando cada petición como haría Cloudflare.

type Offer = { movie_id: string; provider: string; type: string; country: string }
type Call = { method: string; url: URL; body: unknown }

const SUPABASE = 'https://db.test'
const env = { SUPABASE_URL: SUPABASE, SUPABASE_SERVICE_ROLE_KEY: 'k', TMDB_READ_TOKEN: 't', OMDB_API_KEY: 'o' }

class FakeWorld {
  calls: Call[] = []
  movies: Array<Record<string, unknown>> = []
  availability: Offer[] = []
  changes: Array<Offer & { change: string }> = []
  tmdbProviders = new Map<number, { flatrate?: Array<{ provider_id: number; provider_name: string }> }>()
  tmdbStatus = new Map<number, number>()
  tmdbRetryAfter: string | undefined
  countries = ['PT']
  badTmdb = new Set<number>()
  badStatus = 400
  runs: Array<{ id: string; job: string; status: string; period_key?: string }> = []

  addMovie(n: number, extra: Record<string, unknown> = {}) {
    this.movies.push({
      id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
      tmdb_id: n,
      imdb_id: `tt${String(n).padStart(7, '0')}`,
      title: `Movie ${n}`,
      year: 2000,
      original_language: 'en',
      title_es: `Peli ${n}`,
      title_pt: `Filme ${n}`,
      title_en: `Movie ${n}`,
      imdb_rating: 7.1,
      rt_score: 80,
      metascore: 60,
      country_code: 'US',
      updated_at: `2026-01-${String(n).padStart(2, '0')}`,
      ...extra,
    })
  }

  fetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = new URL(typeof input === 'string' || input instanceof URL ? String(input) : input.url)
    const method = init?.method ?? 'GET'
    const body = init?.body ? JSON.parse(String(init.body)) : undefined
    this.calls.push({ method, url, body })
    if (url.hostname === 'api.themoviedb.org') return this.tmdb(url)
    if (url.hostname === 'www.omdbapi.com') return json({ Response: 'True', imdbID: url.searchParams.get('i'), imdbRating: '7.5', Metascore: '71', Ratings: [{ Source: 'Rotten Tomatoes', Value: '88%' }] })
    if (url.origin === SUPABASE) return this.rest(method, url, body, new Headers(init?.headers))
    throw new Error(`host inesperado ${url.hostname}`)
  }

  private tmdb(url: URL): Response {
    const id = Number(url.pathname.split('/')[3])
    const status = this.tmdbStatus.get(id)
    if (status) return new Response('{}', { status, headers: this.tmdbRetryAfter ? { 'Retry-After': this.tmdbRetryAfter } : {} })
    return json({
      id,
      title: `Peli ${id} (es)`,
      original_title: `Movie ${id}`,
      original_language: 'en',
      release_date: '2000-05-01',
      production_countries: [{ iso_3166_1: 'GB', name: 'United Kingdom' }],
      origin_country: ['GB'],
      external_ids: { imdb_id: `tt${String(id).padStart(7, '0')}` },
      credits: { cast: [], crew: [{ job: 'Director', name: 'D' }] },
      translations: { translations: [] },
      videos: { results: [{ site: 'YouTube', type: 'Trailer', key: `k${id}`, iso_639_1: 'en', official: true }] },
      'watch/providers': { results: { PT: { link: 'https://www.themoviedb.org/x', ...(this.tmdbProviders.get(id) ?? { flatrate: [{ provider_id: 8, provider_name: 'Netflix' }] }) } } },
    })
  }

  private rest(method: string, url: URL, body: unknown, headers: Headers): Response {
    const table = url.pathname.replace('/rest/v1/', '')
    if (table === 'films_region_sync') return json(this.countries.map((country) => ({ country })))
    if (table === 'films_movies' && method === 'GET' && url.searchParams.get('select') === 'id') {
      const ids = (url.searchParams.get('id') ?? '').replace(/^in\.\(|\)$/g, '').split(',')
      return json(this.movies.filter((row) => ids.includes(String(row.id))).map((row) => ({ id: row.id })))
    }
    if (table === 'films_movies' && method === 'PATCH') {
      const ids = (url.searchParams.get('id') ?? '').replace(/^in\.\(|\)$/g, '').split(',')
      for (const row of this.movies) if (ids.includes(String(row.id))) row.updated_at = '2026-12-12' // trigger touch_updated_at
      return new Response(null, { status: 204 })
    }
    if (table === 'films_movies' && method === 'GET') {
      const limit = Number(url.searchParams.get('limit') ?? 1000)
      const or = url.searchParams.get('or') ?? ''
      let rows = [...this.movies]
      if (or.includes('country_code.is.null')) {
        rows = rows.filter((row) => row.country_code == null || row.metascore == null).sort((a, b) => String(a.id).localeCompare(String(b.id)))
        const after = url.searchParams.get('id')?.replace('gt.', '')
        if (after) rows = rows.filter((row) => String(row.id) > after)
      } else {
        rows = rows.filter((row) => String(row.updated_at) < '2026-12-01').sort((a, b) => String(a.updated_at).localeCompare(String(b.updated_at)))
      }
      const total = rows.length
      const page = rows.slice(0, limit)
      return json(page, headers.get('Prefer')?.includes('count=exact') ? { 'Content-Range': `0-${page.length - 1}/${total}` } : {})
    }
    if (table === 'films_movies' && method === 'POST') {
      const rows = body as Array<Record<string, unknown>>
      const conflict = url.searchParams.get('on_conflict') as string
      const keys = new Set(Object.keys(rows[0] ?? {}))
      for (const row of rows) expect(new Set(Object.keys(row))).toEqual(keys) // PostgREST: mismas claves en todo el lote
      if (rows.some((row) => this.badTmdb.has(Number(row.tmdb_id)))) {
        return new Response('{"code":"23514","message":"violates check constraint"}', { status: this.badStatus }) // todo el lote falla
      }
      const saved = rows.map((row) => {
        const existing = this.movies.find((movie) => movie[conflict] === row[conflict])
        if (existing) {
          Object.assign(existing, row, { updated_at: '2026-12-12' })
          return existing
        }
        const created = { id: `00000000-0000-4000-9000-${String(row.tmdb_id).padStart(12, '0')}`, ...row, updated_at: '2026-12-12' }
        this.movies.push(created)
        return created
      })
      return headers.get('Prefer')?.includes('return=representation') ? json(saved) : new Response(null, { status: 201 })
    }
    if (table === 'films_availability' && method === 'GET') {
      const ids = (url.searchParams.get('movie_id') ?? '').replace(/^in\.\(|\)$/g, '').split(',')
      return json(this.availability.filter((row) => ids.includes(row.movie_id)))
    }
    if (table === 'films_availability' && method === 'POST') {
      expect(url.searchParams.get('on_conflict')).toBe('movie_id,provider,type,country')
      expect(headers.get('Prefer')).toContain('resolution=merge-duplicates')
      for (const row of body as Offer[]) {
        const key = (o: Offer) => `${o.movie_id}|${o.provider}|${o.type}|${o.country}`
        const index = this.availability.findIndex((o) => key(o) === key(row))
        const offer = { movie_id: row.movie_id, provider: row.provider, type: row.type, country: row.country }
        if (index >= 0) this.availability[index] = offer
        else this.availability.push(offer)
      }
      return new Response(null, { status: 201 })
    }
    if (table === 'films_availability' && method === 'DELETE') {
      const or = url.searchParams.get('or')
      expect(or).toBeTruthy() // nunca un DELETE de toda la película
      const terms = [...(or as string).matchAll(/and\(movie_id\.eq\.([^,]+),provider\.eq\."([^"]+)",type\.eq\."([^"]+)",country\.eq\.([A-Z]{2})\)/g)]
      this.availability = this.availability.filter(
        (o) => !terms.some((t) => t[1] === o.movie_id && t[2] === o.provider && t[3] === o.type && t[4] === o.country),
      )
      return new Response(null, { status: 204 })
    }
    if (table === 'films_availability_changes') {
      this.changes.push(...(body as Array<Offer & { change: string }>))
      return new Response(null, { status: 201 })
    }
    if (table === 'films_provider_names') return new Response(null, { status: 201 })
    if (table === 'films_job_runs' && method === 'POST') {
      const row = body as { job: string; status: string }
      if (this.runs.some((run) => run.job === row.job && run.status === 'running')) {
        return new Response('{"code":"23505"}', { status: 409 }) // films_job_runs_one_running_idx
      }
      const id = `run${this.runs.length + 1}`
      this.runs.push({ id, ...(body as object) } as { id: string; job: string; status: string })
      return json([{ id }])
    }
    if (table === 'films_job_runs' && method === 'PATCH') {
      const id = url.searchParams.get('id')?.replace('eq.', '')
      const run = this.runs.find((item) => item.id === id)
      if (run) Object.assign(run, body)
      return new Response(null, { status: 204 })
    }
    throw new Error(`ruta inesperada ${method} ${table}`)
  }

  count(host: string) {
    return this.calls.filter((call) => call.url.hostname === host).length
  }
}

function json(value: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(value), { status: 200, headers: { 'Content-Type': 'application/json', ...headers } })
}

let world: FakeWorld
const noSleep = { sleep: async () => undefined }

beforeEach(() => {
  world = new FakeWorld()
  vi.stubGlobal('fetch', world.fetch)
})
afterEach(() => {
  vi.unstubAllGlobals()
})

describe('refresco por tandas', () => {
  it('15 fichas en una pasada del cron: 2 llamadas por película y ≤ 42 subrequests contando el despachador', async () => {
    for (let n = 1; n <= 20; n += 1) world.addMovie(n)
    // El tick ya gastó expireStale, relevantRuns y start en el mismo presupuesto; el handler aparta el finish.
    const budget = new Budget()
    for (let i = 0; i < 3; i += 1) budget.spendHard()
    const outcome = await realHandlers({ ...env, VAPID_PUBLIC_KEY: '', VAPID_PRIVATE_KEY: '', VAPID_SUBJECT: '' } as never, budget).weekly_refresh()
    expect(outcome).toMatchObject({ status: 'partial', details: { processed: 15, remaining: 5, rate_limited: false, subrequests: 37 } })
    expect(world.count('api.themoviedb.org')).toBe(15)
    expect(world.count('www.omdbapi.com')).toBe(15)
    expect(budget.used).toBe(3 + world.calls.length)
    budget.spendHard() // finish
    expect(budget.used).toBeLessThanOrEqual(42)
    const moviePosts = world.calls.filter((call) => call.method === 'POST' && call.url.pathname.endsWith('films_movies'))
    expect(moviePosts).toHaveLength(1)
    expect(world.calls.filter((call) => call.url.pathname.endsWith('films_region_sync'))).toHaveLength(1)
    expect(world.calls.filter((call) => call.method === 'GET' && call.url.pathname.endsWith('films_availability'))).toHaveLength(1)
  })

  it('en modo refresco no pide traducciones ni títulos aparte y conserva los title_* guardados', async () => {
    world.addMovie(1)
    await refreshStale(env, 6, 15, noSleep)
    const tmdb = world.calls.filter((call) => call.url.hostname === 'api.themoviedb.org')
    expect(tmdb).toHaveLength(1)
    const append = tmdb[0]?.url.searchParams.get('append_to_response') ?? ''
    expect(append.split(',')).toEqual(['credits', 'external_ids', 'watch/providers', 'videos'])
    expect(tmdb[0]?.url.searchParams.get('include_video_language')).toBe('en,null')
    expect(world.movies[0]).toMatchObject({ title_es: 'Peli 1', title_pt: 'Filme 1', title_en: 'Movie 1', trailer_url: 'https://www.youtube.com/watch?v=k1' })
  })

  it('una ficha antigua sin original_language sí pide traducciones (para rellenar title_*)', async () => {
    world.addMovie(1, { original_language: null, title_pt: null, title_en: null })
    await refreshStale(env, 6, 15, noSleep)
    const tmdb = world.calls.find((call) => call.url.hostname === 'api.themoviedb.org')
    expect(tmdb?.url.searchParams.get('append_to_response')).toContain('translations')
    // Película en inglés sin traducción inglesa: usa el original. Sin portugués: null.
    expect(world.movies[0]).toMatchObject({ title_en: 'Movie 1', title_pt: null })
  })

  it('conserva las notas guardadas si OMDb no trae nada y todas las filas van con las mismas columnas', async () => {
    world.addMovie(1)
    world.addMovie(2, { imdb_rating: null })
    vi.stubGlobal('fetch', async (input: string | URL, init?: RequestInit) => {
      if (String(input).includes('omdbapi')) {
        world.calls.push({ method: 'GET', url: new URL(String(input)), body: undefined })
        return json({ Response: 'False' })
      }
      return world.fetch(input, init)
    })
    const summary = await refreshStale(env, 6, 15, noSleep)
    expect(summary.processed).toBe(2)
    expect(world.movies[0]).toMatchObject({ imdb_rating: 7.1, rt_score: 80, metascore: 60 })
    expect(world.movies[1]).toMatchObject({ imdb_rating: null, rt_score: 80 })
  })

  it('disponibilidad: upsert de lo actual, borra solo lo que se fue y registra arrived/left como antes', async () => {
    world.addMovie(1)
    const id = world.movies[0]?.id as string
    world.availability = [
      { movie_id: id, provider: 'netflix', type: 'subscription', country: 'PT' },
      { movie_id: id, provider: 'prime', type: 'subscription', country: 'PT' },
      { movie_id: id, provider: 'hbo', type: 'subscription', country: 'ES' }, // país no sincronizado: no se toca
    ]
    world.tmdbProviders.set(1, {
      flatrate: [
        { provider_id: 8, provider_name: 'Netflix' },
        { provider_id: 337, provider_name: 'Disney Plus' },
      ],
    })
    await refreshStale(env, 6, 15, noSleep)
    expect(world.availability.map((o) => `${o.country}:${o.provider}`).sort()).toEqual(['ES:hbo', 'PT:disney_plus', 'PT:netflix'])
    expect(world.changes.map((c) => `${c.change}:${c.provider}`).sort()).toEqual(['arrived:disney_plus', 'left:prime'])
    const deletes = world.calls.filter((call) => call.method === 'DELETE')
    expect(deletes).toHaveLength(1)
    // Primero se escribe y luego se borra.
    const order = world.calls.filter((call) => call.url.pathname.endsWith('films_availability') && call.method !== 'GET').map((call) => call.method)
    expect(order).toEqual(['POST', 'DELETE'])
  })

  it('sin cambios de plataformas no hay DELETE ni avisos', async () => {
    world.addMovie(1)
    world.availability = [{ movie_id: world.movies[0]?.id as string, provider: 'netflix', type: 'subscription', country: 'PT' }]
    await refreshStale(env, 6, 15, noSleep)
    expect(world.calls.some((call) => call.method === 'DELETE')).toBe(false)
    expect(world.changes).toEqual([])
  })

  it('no empieza películas que no caben en el presupuesto y lo dice', async () => {
    for (let n = 1; n <= 20; n += 1) world.addMovie(n)
    const summary = await refreshStale(env, 6, 20, { budget: new Budget({ limit: 50, target: 20 }), ...noSleep })
    // 1 lectura + 7 de escrituras reservadas: quedan 12 → 6 películas.
    expect(summary.processed).toBe(6)
    expect(summary.results.filter((item) => item.status === 'skipped')).toHaveLength(14)
    // Presupuesto agotado no es lo mismo que un límite de TMDB/OMDb.
    expect(summary.budget_exhausted).toBe(true)
    expect(summary.rate_limited).toBe(false)
    expect(summary.subrequests).toBeLessThanOrEqual(20)
    expect(summary.remaining).toBe(14)
  })

  it('429 con espera larga: corta la pasada limpiamente, guarda lo hecho y devuelve rate_limited', async () => {
    for (let n = 1; n <= 6; n += 1) world.addMovie(n)
    world.tmdbStatus.set(3, 429)
    world.tmdbRetryAfter = '60'
    const summary = await refreshStale(env, 6, 15, { concurrency: 1, ...noSleep })
    expect(summary.rate_limited).toBe(true)
    expect(summary.budget_exhausted).toBe(false)
    expect(summary.processed).toBe(2)
    expect(summary.results.map((item) => item.status)).toEqual(['upserted', 'upserted', 'skipped', 'skipped', 'skipped', 'skipped'])
    expect(world.calls.filter((call) => call.url.hostname === 'api.themoviedb.org')).toHaveLength(3)
  })

  it('un 404 cuenta como fallo de esa ficha y la pasada sigue', async () => {
    for (let n = 1; n <= 3; n += 1) world.addMovie(n)
    world.tmdbStatus.set(2, 404)
    const summary = await refreshStale(env, 6, 15, noSleep)
    expect(summary).toMatchObject({ processed: 2, failed: 1, requeued: 1, remaining: 0, rate_limited: false })
    const patch = world.calls.filter((call) => call.method === 'PATCH')
    expect(patch).toHaveLength(1)
    expect(patch[0]?.url.searchParams.get('id')).toBe(`in.(${world.movies[1]?.id})`)
    // Ya no está en cabeza de cola.
    expect(world.movies[1]?.updated_at).toBe('2026-12-12')
  })

  it('si Supabase rechaza el lote por una ficha mala, repite fila a fila: las demás se guardan y la mala va al final', async () => {
    for (let n = 1; n <= 4; n += 1) world.addMovie(n)
    world.badTmdb.add(3)
    world.badStatus = 422
    const summary = await refreshStale(env, 6, 15, noSleep)
    expect(summary).toMatchObject({ processed: 3, failed: 1, requeued: 1, remaining: 0, budget_exhausted: false })
    expect(summary.results[2]).toMatchObject({ status: 'error' })
    expect(summary.results[2]?.error).toMatch(/Supabase 422.*pasa al final de la cola/)
    const posts = world.calls.filter((call) => call.method === 'POST' && call.url.pathname.endsWith('films_movies'))
    expect(posts.map((call) => (call.body as unknown[]).length)).toEqual([4, 1, 1, 1, 1])
    // La disponibilidad solo de las guardadas.
    expect(new Set(world.availability.map((o) => o.movie_id)).size).toBe(3)
    expect(world.movies[2]?.updated_at).toBe('2026-12-12') // tocada: fuera de la cabeza de cola
  })

  it('fila a fila sin pasarse: lo que no cabe queda skipped, en cola y con budget_exhausted', async () => {
    for (let n = 1; n <= 6; n += 1) world.addMovie(n)
    world.badTmdb.add(1)
    // 1 lectura + 7 escrituras + 12 de películas = 20 dentro del objetivo; el límite duro deja 3 más para repetir filas.
    const summary = await refreshStale(env, 6, 15, { budget: new Budget({ limit: 23, target: 20 }), ...noSleep })
    expect(summary.subrequests).toBeLessThanOrEqual(23)
    expect(summary.results.map((item) => item.status)).toEqual(['error', 'upserted', 'upserted', 'skipped', 'skipped', 'skipped'])
    expect(summary).toMatchObject({ processed: 2, requeued: 1, remaining: 3, budget_exhausted: true, rate_limited: false })
  })

  it('un 500 de Supabase en el lote no se repite fila a fila: falla la pasada', async () => {
    world.addMovie(1)
    world.badTmdb.add(1)
    world.badStatus = 500
    await expect(refreshStale(env, 6, 15, noSleep)).rejects.toThrow(/Supabase 500/)
  })

  it('un 401 (token mal) no saca las fichas de la cola', async () => {
    world.addMovie(1)
    world.tmdbStatus.set(1, 401)
    const summary = await refreshStale(env, 6, 15, noSleep)
    expect(summary).toMatchObject({ processed: 0, failed: 1, requeued: 0, remaining: 1 })
    expect(world.calls.some((call) => call.method === 'PATCH')).toBe(false)
  })

  it('sin fichas viejas solo gasta la lectura', async () => {
    const summary = await refreshStale(env, 6, 15, noSleep)
    expect(summary).toMatchObject({ processed: 0, remaining: 0, subrequests: 1 })
  })
})

describe('ingesta de una película (añadir al catálogo)', () => {
  it('sigue funcionando y gasta pocas llamadas', async () => {
    const results = await ingestMovies(env, { movies: [{ tmdb_id: 42 }] }, noSleep)
    expect(results[0]).toMatchObject({ status: 'upserted', tmdb_id: 42 })
    expect(world.calls.length).toBeLessThanOrEqual(8)
    expect(world.count('api.themoviedb.org')).toBe(1)
    const tmdb = world.calls.find((call) => call.url.hostname === 'api.themoviedb.org')
    expect(tmdb?.url.searchParams.get('append_to_response')).toContain('translations')
    expect(world.movies[0]).toMatchObject({ title_en: 'Movie 42', title_pt: null, trailer_url: 'https://www.youtube.com/watch?v=k42' })
  })
})

describe('modo relleno country_metascore', () => {
  it('solo pide lo que falta y escribe solo id, tmdb_id, title, country_code y metascore', async () => {
    world.addMovie(1, { country_code: null }) // falta país → TMDB
    world.addMovie(2, { metascore: null }) // falta Metascore → OMDb
    world.addMovie(3, { country_code: null, metascore: null }) // ambos
    world.addMovie(4) // completa: no es candidata
    const summary = await fillCountryMetascore(env, 20, null, noSleep)
    expect(summary).toMatchObject({ processed: 3, country_filled: 2, metascore_filled: 2, remaining: 0, rate_limited: false })
    expect(world.count('api.themoviedb.org')).toBe(2)
    expect(world.count('www.omdbapi.com')).toBe(2)
    const tmdb = world.calls.filter((call) => call.url.hostname === 'api.themoviedb.org')
    expect(tmdb.every((call) => !call.url.searchParams.has('append_to_response'))).toBe(true)
    const writes = world.calls.filter((call) => call.method === 'POST')
    expect(writes).toHaveLength(1)
    expect(world.calls.filter((call) => call.method === 'GET' && call.url.searchParams.get('select') === 'id')).toHaveLength(1)
    expect(writes[0]?.url.searchParams.get('on_conflict')).toBe('id')
    expect(writes[0]?.url.searchParams.get('columns')).toBe('id,tmdb_id,title,country_code,metascore')
    for (const row of (writes[0]?.body ?? []) as object[]) expect(Object.keys(row).sort()).toEqual(['country_code', 'id', 'metascore', 'title', 'tmdb_id'])
    expect(world.calls.some((call) => call.url.pathname.includes('films_availability'))).toBe(false)
    expect(world.movies.slice(0, 3).map((m) => [m.country_code, m.metascore])).toEqual([
      ['GB', 60],
      ['US', 71],
      ['GB', 71],
    ])
    expect(summary.subrequests).toBe(world.calls.length)
  })

  it('no crea filas: si una ficha se borró entre la lectura y la escritura, no va en el upsert', async () => {
    world.addMovie(1, { country_code: null })
    world.addMovie(2, { country_code: null })
    const original = world.fetch
    vi.stubGlobal('fetch', async (input: string | URL, init?: RequestInit) => {
      const url = new URL(String(input))
      if (url.searchParams.get('select') === 'id') world.movies = world.movies.filter((m) => m.tmdb_id !== 2) // borrada justo antes
      return original(input, init)
    })
    await fillCountryMetascore(env, 20, null, noSleep)
    const post = world.calls.find((call) => call.method === 'POST')
    expect(((post?.body ?? []) as Array<{ tmdb_id: number }>).map((row) => row.tmdb_id)).toEqual([1])
    expect(world.movies).toHaveLength(1)
  })

  it('el cursor avanza aunque una ficha no se pueda completar, así el cliente no da vueltas', async () => {
    world.addMovie(1, { metascore: null, imdb_id: null }) // sin imdb_id: no hay a quién preguntar
    world.addMovie(2, { metascore: null })
    const first = await fillCountryMetascore(env, 1, null, noSleep)
    expect(first).toMatchObject({ processed: 1, metascore_filled: 0, remaining: 1 })
    const second = await fillCountryMetascore(env, 1, first.next_after, noSleep)
    expect(second).toMatchObject({ processed: 1, metascore_filled: 1, remaining: 0 })
  })
})

describe('cerrojo de /api/admin/refresh', () => {
  it('usa el mismo cerrojo que el cron: si hay un refresco en marcha no entra, y al acabar lo libera', async () => {
    world.runs.push({ id: 'cron', job: 'weekly_refresh', status: 'running', period_key: '2026-W50' })
    const budget = new Budget()
    expect(await acquireRefreshLock(env, budget, 'refresh')).toBeNull()
    world.runs[0]!.status = 'partial'
    const lock = await acquireRefreshLock(env, budget, 'refresh')
    expect(lock).not.toBeNull()
    expect(world.runs[1]).toMatchObject({ job: 'weekly_refresh', status: 'running' })
    expect(world.runs[1]?.period_key).toMatch(/^manual-refresh-/)
    // Mientras dura, otra llamada (o el cron) no entra.
    expect(await acquireRefreshLock(env, budget, 'fill')).toBeNull()
    await releaseRefreshLock(lock!, { status: 'ok' })
    expect(world.runs[1]?.status).toBe('ok')
    // Las llamadas a films_job_runs cuentan en el presupuesto.
    expect(budget.used).toBe(world.calls.length)
  })
})
