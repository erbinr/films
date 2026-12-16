import { afterEach, describe, expect, it, vi } from 'vitest'
import { AI_USER_IDS, isAiUser } from '../src/lib/ai-sorteo'
import type { MovieDetails, UserStatus } from '../src/lib/types'
import { buildContext, currentlyValid, parseRawReply, sanitizePicks, wantedPicks, type AiRawReply } from './ai-context'
import { claudeUsage, costUsd, geminiUsage } from './ai-pricing'
import { pickProvider } from './ai-providers'
import { handleAiMessage, handleAiStart, handleAiStatus, parseStartBody, pooledStatuses } from './ai-sorteo'
import { lisbonMonth, summarizeSpend } from './ai-spend'

const ERBIN = AI_USER_IDS[0] as string
const VANE = AI_USER_IDS[1] as string
const OTHER = '11111111-2222-4333-8444-555555555555'

const movie = (id: string, patch: Partial<MovieDetails> = {}): MovieDetails => ({
  id,
  tmdb_id: null,
  imdb_id: null,
  title: 'Una película',
  original_title: 'Una película',
  original_language: 'en',
  title_es: null,
  title_pt: null,
  title_en: null,
  year: 2020,
  country_code: 'US',
  genres: ['Drama'],
  runtime: 100,
  overview: 'Una historia.',
  poster_url: null,
  backdrop_url: null,
  trailer_url: null,
  imdb_rating: 7.5,
  rt_score: 90,
  metascore: null,
  tmdb_vote_average: null,
  director: 'Alguien',
  main_cast: null,
  created_at: null,
  catalog_visible: true,
  catalog_source: 'catalog',
  in_cinema: false,
  cinema_left_at: null,
  availability: [{ id: `${id}-a`, movie_id: id, provider: 'netflix', type: 'subscription', price_eur: null, url: null, country: 'PT', checked_at: '' }],
  ...patch,
})

const status = (userId: string, movieId: string, value: UserStatus['status'], rating: number | null = null): UserStatus => ({
  id: `${userId}-${movieId}`,
  user_id: userId,
  movie_id: movieId,
  status: value,
  rating,
  watched_at: null,
  created_at: '2026-01-01T00:00:00Z',
})

const reply = (patch: Partial<AiRawReply> = {}): AiRawReply => ({ mensaje: 'Hola', tipo: 'recomendaciones', repetir: false, peliculas: [], ...patch })

describe('acceso', () => {
  it('solo las cuentas de Erbin y Vane', () => {
    expect(isAiUser(ERBIN)).toBe(true)
    expect(isAiUser(VANE)).toBe(true)
    expect(isAiUser(OTHER)).toBe(false)
    expect(isAiUser('00000000-0000-4000-8000-00000000d3b0')).toBe(false) // demo
    expect(isAiUser(null)).toBe(false)
  })
})

describe('sanitizePicks', () => {
  const refs = ['a', 'b', 'c', 'd', 'e']
  const base = { refs, valid: new Set(['a', 'b', 'c', 'd']), horror: new Set(['e']), recommended: new Set<string>(), rand: () => 0 }

  it('descarta referencias inventadas, ids que no son candidatas y terror', () => {
    const picks = sanitizePicks({
      ...base,
      wanted: 2,
      reply: reply({ peliculas: [{ ref: 'p99', motivo: 'inventada' }, { ref: 'tt123', motivo: 'id ajeno' }, { ref: 'p5', motivo: 'terror' }, { ref: 'p2', motivo: 'buena' }] }),
    })
    expect(picks[0]).toEqual({ id: 'b', reason: 'buena' })
    expect(picks).toHaveLength(2)
    expect(picks[1]?.filled).toBe(true)
    expect(picks.map((pick) => pick.id)).not.toContain('e')
  })

  it('no repite las ya recomendadas salvo que se pidan, ni dos veces la misma', () => {
    const recommended = new Set(['a'])
    const noRepeat = sanitizePicks({ ...base, recommended, wanted: 1, reply: reply({ peliculas: [{ ref: 'p1', motivo: 'otra vez' }, { ref: 'p3', motivo: 'nueva' }] }) })
    expect(noRepeat.map((pick) => pick.id)).toEqual(['c'])
    const repeat = sanitizePicks({ ...base, recommended, wanted: 1, reply: reply({ repetir: true, peliculas: [{ ref: 'p1', motivo: 'la pidieron' }] }) })
    expect(repeat.map((pick) => pick.id)).toEqual(['a'])
    const twice = sanitizePicks({ ...base, wanted: 2, reply: reply({ peliculas: [{ ref: 'p3', motivo: 'x' }, { ref: 'P3', motivo: 'y' }] }) })
    expect(new Set(twice.map((pick) => pick.id)).size).toBe(2)
  })

  it('completa con candidatas válidas que no salieron y no se pasa de la cantidad', () => {
    const picks = sanitizePicks({ ...base, recommended: new Set(['a']), wanted: 3, reply: reply() })
    expect(picks).toHaveLength(3)
    expect(picks.every((pick) => pick.filled && ['b', 'c', 'd'].includes(pick.id))).toBe(true)
    const capped = sanitizePicks({ ...base, wanted: 1, reply: reply({ peliculas: [{ ref: 'p1', motivo: '' }, { ref: 'p2', motivo: '' }] }) })
    expect(capped).toHaveLength(1)
  })

  it('una pregunta («respuesta») no se rellena', () => {
    expect(sanitizePicks({ ...base, wanted: wantedPicks(false, 2, reply({ tipo: 'respuesta' })), reply: reply({ tipo: 'respuesta' }) })).toEqual([])
  })

  it('cantidad por turno: la del formulario al empezar; luego la que proponga la IA (máx. 4)', () => {
    expect(wantedPicks(true, 3, reply({ peliculas: [{ ref: 'p1', motivo: '' }] }))).toBe(3)
    expect(wantedPicks(false, 3, reply({ peliculas: [{ ref: 'p1', motivo: '' }] }))).toBe(1)
    expect(wantedPicks(false, 2, reply())).toBe(2)
  })

  it('lo visto u ocultado después de empezar deja de valer', () => {
    const movies = new Map([['a', movie('a')], ['b', movie('b')], ['c', movie('c', { genres: ['Terror'] })]])
    const result = currentlyValid(['a', 'b', 'c'], movies, [status(ERBIN, 'a', 'watched')])
    expect([...result.valid]).toEqual(['b'])
    expect([...result.horror]).toEqual(['c'])
  })
})

describe('parseRawReply', () => {
  it('lee JSON (también entre ```), y rechaza lo que no lo es', () => {
    expect(parseRawReply('{"mensaje":"Hola","tipo":"recomendaciones","repetir":false,"peliculas":[{"ref":"p1","motivo":"m"}]}')?.peliculas).toEqual([{ ref: 'p1', motivo: 'm' }])
    expect(parseRawReply('```json\n{"mensaje":"x","peliculas":[]}\n```')?.tipo).toBe('recomendaciones')
    expect(parseRawReply('no es json')).toBeNull()
  })
})

describe('coste por proveedor', () => {
  it('Gemini 3.1 Flash-Lite: 0,25 entrada, 0,025 cacheada, 1,50 salida (razonamiento incluido)', () => {
    const usage = geminiUsage({ promptTokenCount: 1_000_000, cachedContentTokenCount: 400_000, candidatesTokenCount: 100_000, thoughtsTokenCount: 100_000 })
    expect(usage).toEqual({ input: 600_000, cached: 400_000, cacheWrite: 0, output: 200_000 })
    expect(costUsd('gemini-3.1-flash-lite', usage)).toBeCloseTo(0.15 + 0.01 + 0.3, 6)
  })
  it('Claude Haiku 5.5: 0,10 entrada, 0,125 escritura, 0,01 lectura, 0,50 salida; más de 100K, tarifa larga', () => {
    const usage = claudeUsage({ input_tokens: 10_000, cache_creation_input_tokens: 20_000, cache_read_input_tokens: 50_000, output_tokens: 2_000 })
    expect(costUsd('claude-haiku-5-5', usage)).toBeCloseTo((10_000 * 0.1 + 20_000 * 0.125 + 50_000 * 0.01 + 2_000 * 0.5) / 1e6, 9)
    const long = claudeUsage({ input_tokens: 150_000, output_tokens: 1_000 })
    expect(costUsd('claude-haiku-5-5', long)).toBeCloseTo((150_000 * 0.5 + 1_000 * 2.5) / 1e6, 9)
  })
  it('modelo sin precio: null (se registra sin coste)', () => {
    expect(costUsd('otro-modelo', { input: 1, output: 1, cached: 0, cacheWrite: 0 })).toBeNull()
    expect(costUsd('claude-haiku-5-5-20270101', { input: 50_000, output: 0, cached: 0, cacheWrite: 0 })).toBeCloseTo(0.005, 9)
  })
})

describe('gasto compartido', () => {
  it('suma lo de Erbin y lo de Vane, por proveedor, con total y mes en curso (Lisboa)', () => {
    const now = new Date('2026-12-16T12:00:00Z')
    const spend = summarizeSpend(
      [
        { provider: 'gemini', cost_usd: '0.001', created_at: '2026-12-10T10:00:00Z' },
        { provider: 'claude', cost_usd: 0.002, created_at: '2026-12-11T10:00:00Z' },
        { provider: 'gemini', cost_usd: 0.004, created_at: '2026-11-30T23:30:00Z' }, // 30-nov en Lisboa
        { provider: 'claude', cost_usd: null, created_at: '2026-12-12T10:00:00Z' },
      ],
      now,
    )
    expect(spend.total).toEqual({ gemini: 0.005, claude: 0.002, total: 0.007 })
    expect(spend.month).toEqual({ gemini: 0.001, claude: 0.002, total: 0.003 })
    expect(spend.calls).toBe(4)
    expect(lisbonMonth(new Date('2026-07-31T23:30:00Z'))).toBe('2026-08') // verano: UTC+1
  })
})

describe('opciones del servidor', () => {
  it('cantidad de 1 a 4 y opciones saneadas', () => {
    const parsed = parseStartBody({ options: { count: 9, genres: ['Drama', 3], maxRuntime: 5, forTwo: false }, country: 'pt' })
    expect('error' in parsed).toBe(false)
    if ('error' in parsed) return
    expect(parsed.options).toEqual({ forTwo: false, genres: ['Drama'], maxRuntime: 30, includeBuy: false, count: 4, ai: true })
    expect(parsed.country).toBe('PT')
    const zero = parseStartBody({ options: { count: 0 } })
    expect('error' in zero ? 0 : zero.options.count).toBe(1)
  })
  it('«los dos» une los estados del hogar como la app', () => {
    const rows = [status(ERBIN, 'a', 'watchlist'), status(VANE, 'a', 'watched'), status(VANE, 'b', 'not_interested')]
    expect(pooledStatuses(rows, ERBIN, false).map((row) => row.movie_id)).toEqual(['a'])
    expect(pooledStatuses(rows, ERBIN, true).find((row) => row.movie_id === 'a')?.status).toBe('watched')
    expect(pooledStatuses(rows, ERBIN, true)).toHaveLength(2)
  })
  it('proveedor: el preferido si tiene clave; si no, el otro; si no, ninguno', () => {
    expect(pickProvider('claude', { gemini: true, claude: true })).toBe('claude')
    expect(pickProvider('claude', { gemini: true, claude: false })).toBe('gemini')
    expect(pickProvider(null, { gemini: false, claude: true })).toBe('claude')
    expect(pickProvider('gemini', { gemini: false, claude: false })).toBeNull()
  })
  it('el contexto usa referencias cortas, sin uuids, y deja fuera campos vacíos', () => {
    const context = buildContext({
      candidates: [movie('11111111-aaaa-4aaa-8aaa-111111111111'), movie('22222222-bbbb-4bbb-8bbb-222222222222', { director: null })],
      options: { forTwo: true, genres: [], maxRuntime: 150, includeBuy: false, count: 1, ai: true },
      forTwo: true,
      country: 'PT',
      people: ['Erbin', 'Vanessa'],
      tastes: [],
      providerNames: { netflix: 'Netflix' },
      rand: () => 0.99,
    })
    expect(context.json).not.toContain('11111111-aaaa')
    expect(context.json).toContain('"r":"p1"')
    expect(context.json).toContain('"ver":["Netflix"]')
    expect(context.refs).toHaveLength(2)
  })
})

// ---------- Rutas, con Supabase y la IA simulados ----------

type World = { usage: Array<Record<string, unknown>>; sessions: Array<Record<string, unknown>>; aiCalls: string[] }

function fakeWorld(userId: string, aiText: string): World & { fetch: typeof fetch } {
  const world: World = { usage: [], sessions: [], aiCalls: [] }
  const movies = [
    movie('m-drama'),
    movie('m-terror', { genres: ['Terror'] }),
    movie('m-vista'),
    movie('m-larga', { runtime: 200 }),
    movie('m-comedia', { genres: ['Comedia'] }),
  ]
  const jsonResponse = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
  const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
    const method = init?.method ?? 'GET'
    if (url.includes('/auth/v1/user')) return jsonResponse({ id: userId })
    if (url.includes('generativelanguage.googleapis.com')) {
      world.aiCalls.push(String(init?.body ?? ''))
      return jsonResponse({
        candidates: [{ content: { parts: [{ text: aiText }] } }],
        usageMetadata: { promptTokenCount: 2000, cachedContentTokenCount: 1500, candidatesTokenCount: 100 },
      })
    }
    const path = decodeURIComponent(url.split('/rest/v1/')[1] ?? '')
    if (path.startsWith('films_profiles?user_id')) return jsonResponse([{ user_id: userId, country: 'PT', household_id: 'h1', display_name: 'Erbin', ai_provider: 'claude', hide_horror: true, min_imdb: null, min_rt: null }])
    if (path.startsWith('films_profiles?household_id')) return jsonResponse([{ user_id: ERBIN, display_name: 'Erbin' }, { user_id: VANE, display_name: 'Vanessa' }])
    if (path.startsWith('films_user_status')) return jsonResponse([status(VANE, 'm-vista', 'watched', 9)])
    if (path.startsWith('films_movies?select=id,genres')) return jsonResponse(movies.map((item) => ({ id: item.id, genres: item.genres })))
    if (path.startsWith('films_movies')) return jsonResponse(movies.map(({ availability, ...rest }) => ({ ...rest, films_availability: availability })))
    if (path.startsWith('films_provider_names')) return jsonResponse([{ slug: 'netflix', name: 'Netflix' }])
    if (path.startsWith('films_ai_sessions') && method === 'GET') {
      if (path.includes('context_hash=eq')) return jsonResponse([])
      return jsonResponse(world.sessions.filter((row) => path.includes(`id=eq.${String(row.id)}`) && path.includes(`user_id=eq.${String(row.user_id)}`)))
    }
    if (path.startsWith('films_ai_sessions') && method === 'POST') {
      const row = { id: '99999999-9999-4999-8999-999999999999', ...(JSON.parse(String(init?.body)) as Record<string, unknown>) }
      world.sessions.push(row)
      return jsonResponse([{ id: row.id }], 201)
    }
    if (path.startsWith('films_ai_sessions') && method === 'PATCH') {
      Object.assign(world.sessions[0] ?? {}, JSON.parse(String(init?.body)) as Record<string, unknown>)
      return new Response(null, { status: 204 })
    }
    if (path.startsWith('films_ai_sessions') && method === 'DELETE') return new Response(null, { status: 204 })
    if (path.startsWith('films_ai_usage') && method === 'POST') {
      world.usage.push(JSON.parse(String(init?.body)) as Record<string, unknown>)
      return new Response(null, { status: 201 })
    }
    if (path.startsWith('films_ai_usage')) return jsonResponse(world.usage.map((row, index) => ({ id: index, provider: row.provider, cost_usd: row.cost_usd, created_at: new Date().toISOString() })))
    throw new Error(`fetch inesperado: ${method} ${path}`)
  }) as typeof fetch
  return Object.assign(world, { fetch: fetchImpl })
}

const env = { SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'service', GEMINI_API_KEY: 'g-key', GEMINI_MODEL: 'gemini-3.1-flash-lite' }
const post = (path: string, body: unknown) =>
  new Request(`https://films.test${path}`, { method: 'POST', headers: { Authorization: 'Bearer user-token' }, body: JSON.stringify(body) })

afterEach(() => vi.unstubAllGlobals())

describe('rutas del sorteo con IA', () => {
  it('otra cuenta recibe 403 y no se llama a la IA', async () => {
    const world = fakeWorld(OTHER, '{}')
    vi.stubGlobal('fetch', world.fetch)
    expect((await handleAiStart(post('/api/ai/sorteo', { options: {} }), env)).status).toBe(403)
    expect((await handleAiStatus(new Request('https://films.test/api/ai/status', { headers: { Authorization: 'Bearer t' } }), env)).status).toBe(403)
    expect((await handleAiMessage(post('/api/ai/sorteo/99999999-9999-4999-8999-999999999999', { text: 'hola' }), env, '99999999-9999-4999-8999-999999999999')).status).toBe(403)
    expect(world.aiCalls).toHaveLength(0)
  })

  it('sin sesión: 401', async () => {
    vi.stubGlobal('fetch', fakeWorld(ERBIN, '{}').fetch)
    const response = await handleAiStart(new Request('https://films.test/api/ai/sorteo', { method: 'POST', body: '{}' }), env)
    expect(response.status).toBe(401)
  })

  it('recalcula las candidatas en el servidor, filtra lo que inventa la IA y registra el gasto', async () => {
    // Sin clave de Claude: aunque el perfil prefiere Claude, se usa Gemini.
    const aiText = JSON.stringify({
      mensaje: 'Para hoy',
      tipo: 'recomendaciones',
      repetir: false,
      peliculas: [{ ref: 'p42', motivo: 'inventada' }, { ref: 'p1', motivo: 'la primera' }],
    })
    const world = fakeWorld(ERBIN, aiText)
    vi.stubGlobal('fetch', world.fetch)
    const response = await handleAiStart(post('/api/ai/sorteo', { options: { forTwo: true, maxRuntime: 150, count: 2 }, country: 'PT' }), env)
    expect(response.status).toBe(200)
    const body = (await response.json()) as { candidates: number; turn: { picks: Array<{ id: string; filled?: boolean }>; provider: string }; spend: { total: { gemini: number } } }
    // Fuera: terror, la que vio Vane («los dos») y la de 200 min.
    expect(body.candidates).toBe(2)
    expect(body.turn.provider).toBe('gemini')
    expect(body.turn.picks).toHaveLength(2)
    expect(body.turn.picks.map((pick) => pick.id).sort()).toEqual(['m-comedia', 'm-drama'])
    expect(body.turn.picks.filter((pick) => pick.filled)).toHaveLength(1)
    // El contexto no lleva las excluidas.
    const sent = world.aiCalls[0] ?? ''
    expect(sent.match(/\\"r\\":\\"p\d+/g)).toHaveLength(2)
    expect(sent).toContain('Comedia')
    expect(sent).not.toContain('Terror\\"')
    expect(sent).toContain('gustos\\":[{\\"t\\":\\"Una película (2020)') // la vista sí va como señal de gustos, con su nota
    expect(world.usage[0]).toMatchObject({ user_id: ERBIN, provider: 'gemini', input_tokens: 500, cached_tokens: 1500, output_tokens: 100 })
    expect(body.spend.total.gemini).toBe(0.000313) // 0,0003125 redondeado a 6 decimales

    // Segundo mensaje: no repite las que ya salieron y el JSON de la sesión se reutiliza tal cual.
    const again = await handleAiMessage(post('/api/ai/sorteo/x', { text: 'Más opciones' }), env, '99999999-9999-4999-8999-999999999999')
    expect(again.status).toBe(200)
    const next = (await again.json()) as { turn: { picks: unknown[] } }
    expect(next.turn.picks).toEqual([])
    expect(world.aiCalls[1]).toContain('Ya recomendadas en esta conversación')
    const systemOf = (raw: string | undefined) => JSON.stringify((JSON.parse(raw ?? '{}') as { systemInstruction?: unknown }).systemInstruction)
    expect(systemOf(world.aiCalls[1])).toBe(systemOf(world.aiCalls[0]))
    expect(world.usage).toHaveLength(2)
  })

  it('sin ninguna clave: 503 con aviso para usar el sorteo al azar', async () => {
    vi.stubGlobal('fetch', fakeWorld(VANE, '{}').fetch)
    const response = await handleAiStart(post('/api/ai/sorteo', { options: {} }), { ...env, GEMINI_API_KEY: '' })
    expect(response.status).toBe(503)
    expect(await response.json()).toMatchObject({ fallback: true, code: 'no_provider' })
  })

  it('si la IA falla: error claro con fallback al azar', async () => {
    const world = fakeWorld(VANE, 'esto no es json')
    vi.stubGlobal('fetch', world.fetch)
    const response = await handleAiStart(post('/api/ai/sorteo', { options: {} }), env)
    expect(response.status).toBe(502)
    expect(await response.json()).toMatchObject({ fallback: true })
    expect(world.usage).toHaveLength(1) // los tokens gastados se registran igual
  })
})
