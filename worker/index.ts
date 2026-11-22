import { tokenMatches, readBearer } from './auth'
import { advanceCinema, readCinemaPublic } from './cinema'
import { ingestMovies, refreshStale } from './ingest'
import { loadUserSignals } from './signals'
import { parseIngestBody, parseRefreshDays } from './tmdb'

type SecretEnv = Env & {
  TMDB_READ_TOKEN: string
  SUPABASE_SERVICE_ROLE_KEY: string
  INGEST_TOKEN: string
  OMDB_API_KEY?: string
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
      return json({ googleClientId: env.GOOGLE_CLIENT_ID })
    }
    if (url.pathname === '/api/cinema' && request.method === 'GET') return handleCinema(request, env, ctx)
    if (url.pathname === '/api/admin/ingest') return handleIngest(request, env)
    if (url.pathname === '/api/admin/refresh') return handleRefresh(request, env)
    if (url.pathname === '/api/admin/user-signals') return handleSignals(request, env)
    if (url.pathname === '/api/admin/cinema' && request.method === 'GET') return handleCinemaAdmin(request, env)
    if (url.pathname === '/api/admin/cinema/refresh') return handleCinemaRefresh(request, env)
    return json({ error: 'No existe.' }, 404)
  },

  async scheduled(controller, env, ctx): Promise<void> {
    if (controller.cron === '*/10 * * * *') {
      ctx.waitUntil(runCinema(env))
      return
    }
    if (!env.TMDB_READ_TOKEN || !env.SUPABASE_SERVICE_ROLE_KEY) {
      console.error(JSON.stringify({ message: 'weekly refresh skipped', error: 'missing secrets' }))
      return
    }
    ctx.waitUntil(
      refreshStale(env, 7)
        .then((results) => {
          const failed = results.filter((item) => item.status === 'error').length
          console.log(JSON.stringify({ message: 'weekly refresh', checked: results.length, failed }))
        })
        .catch((error: unknown) => {
          console.error(
            JSON.stringify({
              message: 'weekly refresh failed',
              error: error instanceof Error ? error.message : 'unknown',
            }),
          )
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
    const failed = results.filter((item) => item.status === 'error').length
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
  return json(current)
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
    const progress = await advanceCinema(env)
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
    await advanceCinema(env)
  } catch (error) {
    console.error(JSON.stringify({ message: 'cinema batch failed', error: error instanceof Error ? error.message : 'unknown' }))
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
  const parsed = parseRefreshDays(parsedJson.value)
  if ('error' in parsed) return json({ error: parsed.error }, 400)
  try {
    const results = await refreshStale(env, parsed.days)
    const failed = results.filter((item) => item.status === 'error').length
    console.log(JSON.stringify({ message: 'refresh', older_than_days: parsed.days, checked: results.length, failed }))
    return json({ ok: failed === 0, older_than_days: parsed.days, checked: results.length, results })
  } catch (error) {
    console.error(JSON.stringify({ message: 'refresh failed', error: error instanceof Error ? error.message : 'unknown' }))
    return json({ error: 'No se pudo refrescar el catálogo.' }, 502)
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
