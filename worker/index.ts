import { tokenMatches, readBearer } from './auth'
import { advanceCinema, readCinemaPublic } from './cinema'
import { addCatalogMovie, RateLimitError, searchCatalogExternal } from './catalog-add'
import { backfillMainCast } from './cast-backfill'
import { lastRuns } from './job-runs'
import { Budget } from './budget'
import { acquireRefreshLock, releaseRefreshLock, runScheduled, type RefreshLock } from './dispatch'
import { fillCountryMetascore, ingestMovies, refreshStale } from './ingest'
import { sendTestNotification } from './notify'
import { normalizeRegionCode, syncRegion } from './region'
import { loadUserSignals } from './signals'
import { parseIngestBody, parseRefreshBody } from './tmdb'
import { authorizeUser } from './user-auth'
import { handleAiMessage, handleAiStart, handleAiStatus } from './ai-sorteo'

type SecretEnv = Env & {
  TMDB_READ_TOKEN: string
  SUPABASE_SERVICE_ROLE_KEY: string
  INGEST_TOKEN: string
  OMDB_API_KEY?: string
  SERPAPI_KEY?: string
  VAPID_PUBLIC_KEY?: string
  VAPID_PRIVATE_KEY?: string
  VAPID_SUBJECT?: string
  APNS_KEY_ID?: string
  APNS_TEAM_ID?: string
  APNS_PRIVATE_KEY?: string
  // Sorteo con IA (opcionales): sin clave, ese proveedor no se puede elegir.
  GEMINI_API_KEY?: string
  ANTHROPIC_API_KEY?: string
}

const JSON_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
}

export default {
  async fetch(request, env, ctx): Promise<Response> {
    const url = new URL(request.url)
    if (url.pathname === '/api/config' && request.method === 'GET') {
      return json({
        googleClientId: env.GOOGLE_CLIENT_ID,
        vapidPublicKey: env.VAPID_PUBLIC_KEY ?? null,
      })
    }
    if (url.pathname === '/api/geo' && request.method === 'GET') return handleGeo(request)
    if (url.pathname === '/api/cinema' && request.method === 'GET') return handleCinema(request, env, ctx)
    if (url.pathname === '/api/cast-backfill' && request.method === 'GET') return handleCastBackfill(request, env, ctx)
    const regionMatch = /^\/api\/region\/([A-Za-z]{2})$/.exec(url.pathname)
    if (regionMatch && request.method === 'GET') return handleRegion(request, env, regionMatch[1] ?? '')
    if (url.pathname === '/api/search' && request.method === 'GET') return handleSearch(request, env)
    if (url.pathname === '/api/movies' && request.method === 'POST') return handleAddMovie(request, env)
    if (url.pathname === '/api/ai/status' && request.method === 'GET') return handleAiStatus(request, env)
    if (url.pathname === '/api/ai/sorteo' && request.method === 'POST') return handleAiStart(request, env)
    const aiMessage = /^\/api\/ai\/sorteo\/([0-9a-fA-F-]{36})$/.exec(url.pathname)
    if (aiMessage && request.method === 'POST') return handleAiMessage(request, env, aiMessage[1] ?? '')
    if (url.pathname === '/api/notifications/test' && request.method === 'POST') return handleNotificationTest(request, env)
    if (url.pathname === '/api/admin/ingest') return handleIngest(request, env)
    if (url.pathname === '/api/admin/refresh') return handleRefresh(request, env)
    if (url.pathname === '/api/admin/user-signals') return handleSignals(request, env)
    if (url.pathname === '/api/admin/jobs' && request.method === 'GET') return handleJobs(request, env)
    if (url.pathname === '/api/admin/cinema' && request.method === 'GET') return handleCinemaAdmin(request, env)
    if (url.pathname === '/api/admin/cinema/refresh') return handleCinemaRefresh(request, env)
    return json({ error: 'No existe.' }, 404)
  },

  // Un solo cron cada 10 minutos. El despachador decide qué toca (ver dispatch.ts y scheduler.ts);
  // no mira controller.cron, así que da igual qué disparador antiguo siga activo.
  async scheduled(_controller, env, ctx): Promise<void> {
    ctx.waitUntil(
      runScheduled(env).catch((error: unknown) => {
        console.error(JSON.stringify({ message: 'dispatcher failed', error: error instanceof Error ? error.message : 'unknown' }))
      }),
    )
  },
} satisfies ExportedHandler<SecretEnv>

async function handleIngest(request: Request, env: SecretEnv): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'Usa POST.' }, 405)
  const auth = await authorize(request, env)
  if (auth) return auth
  const parsedJson = await readJson(request)
  if ('error' in parsedJson) return json({ error: parsedJson.error }, 400)
  const parsed = parseIngestBody(parsedJson.value)
  if ('error' in parsed) return json({ error: parsed.error }, 400)
  try {
    const results = await ingestMovies(env, parsed.body)
    const failed = results.filter((item) => item.status !== 'upserted').length
    console.log(JSON.stringify({ message: 'ingest', count: results.length, failed }))
    return json({ ok: failed === 0, results })
  } catch (error) {
    console.error(JSON.stringify({ message: 'ingest failed', error: error instanceof Error ? error.message : 'unknown' }))
    return json({ error: 'No se pudo guardar el catálogo.' }, 502)
  }
}

async function handleCinema(_request: Request, env: SecretEnv, ctx: ExecutionContext): Promise<Response> {
  const current = await readCinemaPublic(env)
  if (!current.fresh && env.TMDB_READ_TOKEN && env.SUPABASE_SERVICE_ROLE_KEY) {
    ctx.waitUntil(runCinema(env))
  }
  return jsonPublic(current)
}

async function handleCinemaAdmin(request: Request, env: SecretEnv): Promise<Response> {
  if (request.method !== 'GET') return json({ error: 'Usa GET.' }, 405)
  const auth = await authorize(request, env)
  if (auth) return auth
  return json(await readCinemaPublic(env))
}

async function handleCinemaRefresh(request: Request, env: SecretEnv): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'Usa POST.' }, 405)
  const auth = await authorize(request, env)
  if (auth) return auth
  try {
    const progress = await advanceCinema(env, { list: true })
    return json({ ok: true, ...progress })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'unknown'
    console.error(JSON.stringify({ message: 'cinema refresh failed', error: message }))
    const current = await readCinemaPublic(env).catch(() => null)
    return json({
      ok: false,
      error: message,
      phase: current?.phase ?? 'ready',
      done: current?.done ?? 0,
      pending: current?.pending ?? 0,
      films: current?.films.length ?? 0,
      fresh: current?.fresh ?? false,
    })
  }
}

async function runCinema(env: SecretEnv): Promise<void> {
  if (!env.TMDB_READ_TOKEN || !env.SUPABASE_SERVICE_ROLE_KEY) {
    console.error(JSON.stringify({ message: 'cinema batch skipped', error: 'missing secrets' }))
    return
  }
  try {
    await advanceCinema(env, { list: false })
  } catch (error) {
    console.error(JSON.stringify({ message: 'cinema batch failed', error: error instanceof Error ? error.message : 'unknown' }))
  }
}

async function handleJobs(request: Request, env: SecretEnv): Promise<Response> {
  const auth = await authorize(request, env)
  if (auth) return auth
  const limit = Number(new URL(request.url).searchParams.get('limit') ?? 50)
  try {
    return json({ runs: await lastRuns(env, limit) })
  } catch (error) {
    console.error(JSON.stringify({ message: 'jobs read failed', error: error instanceof Error ? error.message : 'unknown' }))
    return json({ error: 'No se pudo leer el registro de tareas.' }, 502)
  }
}

async function handleSignals(request: Request, env: SecretEnv): Promise<Response> {
  if (request.method !== 'GET') return json({ error: 'Usa GET.' }, 405)
  const auth = await authorize(request, env)
  if (auth) return auth
  try {
    const body = await loadUserSignals(env)
    console.log(JSON.stringify({ message: 'user signals', users: body.users.length }))
    return json(body)
  } catch (error) {
    console.error(JSON.stringify({ message: 'user signals failed', error: error instanceof Error ? error.message : 'unknown' }))
    return json({ error: 'No se pudieron leer las señales.' }, 502)
  }
}

async function handleRefresh(request: Request, env: SecretEnv): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'Usa POST.' }, 405)
  const auth = await authorize(request, env)
  if (auth) return auth
  const parsedJson = await readJson(request)
  if ('error' in parsedJson) return json({ error: parsedJson.error }, 400)
  const parsed = parseRefreshBody(parsedJson.value)
  if ('error' in parsed) return json({ error: parsed.error }, 400)
  const budget = new Budget()
  let lock: RefreshLock | null = null
  try {
    lock = await acquireRefreshLock(env, budget, parsed.mode)
    if (!lock) return json({ error: 'Ya hay un refresco en marcha (cron u otra llamada). Prueba en unos minutos.', locked: true }, 409)
    // El cierre del cerrojo (finish) también cuenta: se aparta antes de empezar.
    const finish = budget.reserve(1, { hard: true })
    if (parsed.mode === 'fill') {
      const summary = await fillCountryMetascore(env, parsed.limit, parsed.after, { budget })
      finish?.release()
      await releaseRefreshLock(lock, { status: summary.remaining === 0 ? 'ok' : 'partial', details: { ...summary } })
      console.log(JSON.stringify({ message: 'refresh fill', ...summary }))
      return json({ ok: summary.failed === 0 && !summary.rate_limited, ...summary, subrequests: budget.used })
    }
    const summary = await refreshStale(env, parsed.days, parsed.limit, { budget })
    finish?.release()
    const { results, ...counts } = summary
    await releaseRefreshLock(lock, { status: summary.remaining === 0 ? 'ok' : 'partial', details: { manual: true, ...counts } })
    console.log(JSON.stringify({ message: 'refresh', older_than_days: parsed.days, limit: parsed.limit, ...counts }))
    return json({
      ok: summary.failed === 0 && !summary.rate_limited,
      older_than_days: parsed.days,
      checked: results.length,
      ...counts,
      subrequests: budget.used,
      results,
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'unknown'
    if (lock) await releaseRefreshLock(lock, { status: 'error', error: message.slice(0, 500) })
    console.error(JSON.stringify({ message: 'refresh failed', error: message }))
    return json({ error: 'No se pudo refrescar el catálogo.' }, 502)
  }
}

async function handleCastBackfill(_request: Request, env: SecretEnv, _ctx: ExecutionContext): Promise<Response> {
  if (!env.TMDB_READ_TOKEN || !env.SUPABASE_SERVICE_ROLE_KEY) return json({ error: 'Faltan secretos del Worker.' }, 503)
  const result = await backfillMainCast(env)
  return json({ ok: result.failed === 0, ...result })
}

async function handleGeo(request: Request): Promise<Response> {
  const cfCountry = (request as Request & { cf?: { country?: string } }).cf?.country
  const header = request.headers.get('CF-IPCountry')
  const country = normalizeRegionCode(cfCountry) ?? normalizeRegionCode(header)
  return json({ country })
}

async function handleRegion(
  _request: Request,
  env: SecretEnv,
  raw: string,
): Promise<Response> {
  const country = normalizeRegionCode(raw)
  if (!country) return json({ error: 'Código de país no válido.' }, 400)
  if (!env.SUPABASE_SERVICE_ROLE_KEY) return json({ error: 'Faltan secretos del Worker.' }, 503)
  try {
    const status = await syncRegion(env, country)
    return json(status)
  } catch (error) {
    console.error(JSON.stringify({ message: 'region sync failed', error: error instanceof Error ? error.message : 'unknown' }))
    return json({
      error: 'No se pudo preparar la disponibilidad de ese país.',
      detail: error instanceof Error ? error.message : 'unknown',
    }, 502)
  }
}

async function handleSearch(request: Request, env: SecretEnv): Promise<Response> {
  const user = await authorizeUser(request, env)
  if (user instanceof Response) return user
  if (!env.TMDB_READ_TOKEN) return json({ error: 'Faltan secretos del Worker.' }, 503)
  const query = new URL(request.url).searchParams.get('q') ?? ''
  try {
    const body = await searchCatalogExternal(env, user.id, query)
    return json(body)
  } catch (error) {
    if (error instanceof RateLimitError) return json({ error: error.message }, 429)
    console.error(JSON.stringify({ message: 'external search failed', error: error instanceof Error ? error.message : 'unknown' }))
    return json({ error: 'No se pudo buscar fuera del catálogo.' }, 502)
  }
}

async function handleAddMovie(request: Request, env: SecretEnv): Promise<Response> {
  const user = await authorizeUser(request, env)
  if (user instanceof Response) return user
  if (!env.TMDB_READ_TOKEN || !env.SUPABASE_SERVICE_ROLE_KEY) return json({ error: 'Faltan secretos del Worker.' }, 503)
  const parsed = await readJson(request)
  if ('error' in parsed) return json({ error: parsed.error }, 400)
  const value = parsed.value as { tmdb_id?: unknown }
  const tmdbId = typeof value.tmdb_id === 'number' ? value.tmdb_id : Number(value.tmdb_id)
  if (!Number.isInteger(tmdbId) || tmdbId <= 0) return json({ error: 'Falta tmdb_id.' }, 400)
  try {
    const body = await addCatalogMovie(env, user.id, tmdbId)
    return json(body)
  } catch (error) {
    if (error instanceof RateLimitError) return json({ error: error.message }, error.message.includes('máximo') || error.message.includes('seguido') ? 429 : 400)
    console.error(JSON.stringify({ message: 'add movie failed', error: error instanceof Error ? error.message : 'unknown' }))
    return json({ error: 'No se pudo añadir la película.' }, 502)
  }
}

async function handleNotificationTest(request: Request, env: SecretEnv): Promise<Response> {
  const user = await authorizeUser(request, env)
  if (user instanceof Response) return user
  try {
    const body = await sendTestNotification(env, user.id)
    return json({ ok: true, ...body })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'No se pudo enviar el aviso de prueba.'
    return json({ error: message }, 400)
  }
}

async function authorize(request: Request, env: SecretEnv): Promise<Response | null> {
  if (!env.INGEST_TOKEN || !env.TMDB_READ_TOKEN || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return json({ error: 'Faltan secretos del Worker. Mira el README.' }, 503)
  }
  const bearer = readBearer(request.headers.get('Authorization'))
  if (!bearer || !(await tokenMatches(bearer, env.INGEST_TOKEN))) {
    return json({ error: 'No autorizado.' }, 401)
  }
  return null
}

async function readJson(request: Request): Promise<{ value: unknown } | { error: string }> {
  const text = await request.text()
  if (text.trim() === '') return { value: {} }
  try {
    return { value: JSON.parse(text) as unknown }
  } catch {
    return { error: 'JSON inválido.' }
  }
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS })
}

function jsonPublic(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=60, stale-while-revalidate=540',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
