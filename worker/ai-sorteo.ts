import {
  AI_MESSAGE_MAX,
  AI_TURNS_MAX,
  isAiProvider,
  isAiUser,
  type AiPick,
  type AiProvider,
  type AiSorteoResponse,
  type AiSpend,
  type AiStatus,
  type AiTurn,
} from '../src/lib/ai-sorteo'
import { DEFAULT_PREFS, passesHousePrefs, type HousePrefs } from '../src/lib/prefs'
import { clampCount, mergeHouseholdStatuses, sorteoCandidates, type SorteoOptions } from '../src/lib/sorteo'
import type { Availability, MovieDetails, UserStatus } from '../src/lib/types'
import {
  AI_INSTRUCTIONS,
  buildContext,
  buildTastes,
  currentlyValid,
  parseRawReply,
  sanitizePicks,
  turnPrompt,
  wantedPicks,
  type AiRawReply,
} from './ai-context'
import { costUsd, type AiUsage, type SpendRow } from './ai-pricing'
import { AiError, availableProviders, callAi, modelFor, pickProvider, type AiEnv, type ApiMessage } from './ai-providers'
import { summarizeSpend } from './ai-spend'
import { rest, restAll, type FilmsEnv } from './db'
import { authorizeUser, jsonError, type AuthedUser } from './user-auth'

// Sorteo con IA (solo Erbin y Vane). El Worker:
//  1. comprueba el usuario autenticado contra la lista (403 al resto);
//  2. vuelve a calcular las candidatas con los datos de la base (las mismas funciones que la app);
//  3. construye el JSON de contexto una vez por sesión y lo guarda en films_ai_sessions;
//  4. llama a la IA, filtra lo que devuelve y registra el gasto en films_ai_usage.

export type AiSorteoEnv = FilmsEnv & AiEnv & { fetchImpl?: typeof fetch }

/** Una sesión dura 24 h desde el último mensaje; después hay que volver a sortear. */
export const SESSION_TTL_MS = 24 * 60 * 60 * 1000
/** Al empezar una sesión se borran las de ese usuario con más de 7 días. */
const SESSION_PURGE_DAYS = 7

type ProfileRow = {
  user_id: string
  country: string | null
  hide_horror: boolean | null
  min_imdb: number | string | null
  min_rt: number | string | null
  household_id: string | null
  display_name: string | null
  ai_provider: string | null
}

type SessionRow = {
  id: string
  user_id: string
  options: SorteoOptions & { forTwo: boolean }
  country: string
  candidate_ids: string[]
  context: string
  context_hash: string
  messages: ApiMessage[]
  turns: AiTurn[]
  recommended: string[]
  created_at: string
  updated_at: string
}

const MOVIE_FIELDS = [
  'id',
  'tmdb_id',
  'imdb_id',
  'title',
  'original_title',
  'original_language',
  'title_es',
  'title_pt',
  'title_en',
  'year',
  'country_code',
  'genres',
  'runtime',
  'overview',
  'poster_url',
  'backdrop_url',
  'trailer_url',
  'imdb_rating',
  'rt_score',
  'metascore',
  'tmdb_vote_average',
  'director',
  'main_cast',
  'created_at',
  'catalog_visible',
  'catalog_source',
  'in_cinema',
  'cinema_left_at',
].join(',')
const AVAILABILITY_FIELDS = 'id,movie_id,provider,type,price_eur,url,country,checked_at'

// ---------- Rutas ----------

export async function handleAiStatus(request: Request, env: AiSorteoEnv): Promise<Response> {
  const user = await allowedUser(request, env)
  if (user instanceof Response) return user
  try {
    const profile = await readProfile(env, user.id)
    return json(await statusFor(env, profile))
  } catch (error) {
    logError('ai status failed', error)
    return jsonError('No se pudo leer el estado del sorteo con IA.', 502)
  }
}

export async function handleAiStart(request: Request, env: AiSorteoEnv): Promise<Response> {
  const user = await allowedUser(request, env)
  if (user instanceof Response) return user
  const body = await readBody(request)
  if (!body) return jsonError('JSON inválido.', 400)
  const parsed = parseStartBody(body)
  if ('error' in parsed) return jsonError(parsed.error, 400)

  try {
    const profile = await readProfile(env, user.id)
    const provider = pickProvider(preferredOf(profile), availableProviders(env))
    if (!provider) return aiUnavailable('No hay ningún proveedor de IA configurado. Usen el sorteo al azar.')

    const country = parsed.country ?? normalizeCountry(profile?.country) ?? 'PT'
    const members = await readMembers(env, user.id, profile)
    const [statuses, movies, providerNames] = await Promise.all([
      readStatuses(env, members.map((member) => member.user_id)),
      readCatalog(env, country),
      readProviderNames(env),
    ])
    const forTwo = members.length > 1 && parsed.options.forTwo
    const pooled = pooledStatuses(statuses, user.id, forTwo)
    const browse = movies.filter((movie) => movie.catalog_visible && movie.availability.some((row) => row.country === country) && passesHousePrefs(movie, prefsOf(profile)))
    const candidates = sorteoCandidates(browse, pooled, parsed.options, country)
    if (candidates.length === 0) return jsonError('Ninguna película encaja con esos filtros.', 422)

    const names = namesOf(members)
    const tastes = buildTastes(movies, statuses, names)
    const fingerprint = await sha256(
      JSON.stringify({
        ids: candidates.map((movie) => movie.id).sort(),
        options: { ...parsed.options, count: undefined, ai: undefined },
        forTwo,
        country,
        tastes,
        providerNames,
      }),
    )
    // Misma huella que una sesión reciente de este usuario: se reutiliza su JSON tal cual
    // (no se reconstruye y el prefijo coincide byte a byte con lo que el proveedor tiene en caché).
    const reused = await findSessionByHash(env, user.id, fingerprint)
    const context = reused
      ? { json: reused.context, refs: reused.candidate_ids }
      : buildContext({ candidates, options: parsed.options, forTwo, country, people: Object.values(names), tastes, providerNames })

    const prompt = turnPrompt({ first: true, count: parsed.options.count, recommendedRefs: [], unavailableRefs: [] })
    const model = modelFor(env, provider)
    const outcome = await askAi(env, user.id, null, provider, model, context.json, [], prompt)
    if (outcome instanceof Response) return outcome

    const movieMap = new Map(movies.map((movie) => [movie.id, movie]))
    const { valid, horror } = currentlyValid(context.refs, movieMap, pooled)
    const picks = sanitizePicks({
      reply: outcome.reply,
      refs: context.refs,
      valid,
      horror,
      recommended: new Set(),
      wanted: wantedPicks(true, parsed.options.count, outcome.reply),
    })
    const turn = assistantTurn(outcome.reply, picks, provider, model)
    const now = new Date().toISOString()
    const session = await insertSession(env, {
      user_id: user.id,
      options: { ...parsed.options, forTwo },
      country,
      candidate_ids: context.refs,
      context: context.json,
      context_hash: fingerprint,
      messages: [
        { role: 'user', content: prompt },
        { role: 'assistant', content: outcome.text },
      ],
      turns: [turn],
      recommended: picks.map((pick) => pick.id),
      created_at: now,
      updated_at: now,
    })
    await recordUsage(env, user.id, session.id, provider, model, outcome.usage)
    await purgeOldSessions(env, user.id).catch((error: unknown) => logError('ai purge failed', error))
    const response: AiSorteoResponse = { sessionId: session.id, candidates: valid.size, turn, spend: await readSpend(env) }
    return json(response)
  } catch (error) {
    logError('ai start failed', error)
    return aiFailed('No se pudo preparar el sorteo con IA.')
  }
}

export async function handleAiMessage(request: Request, env: AiSorteoEnv, sessionId: string): Promise<Response> {
  const user = await allowedUser(request, env)
  if (user instanceof Response) return user
  if (!/^[0-9a-f-]{36}$/i.test(sessionId)) return jsonError('Conversación no válida.', 400)
  const body = await readBody(request)
  const text = typeof (body as { text?: unknown } | null)?.text === 'string' ? (body as { text: string }).text.trim() : ''
  if (!text) return jsonError('Escribe algo.', 400)
  if (text.length > AI_MESSAGE_MAX) return jsonError(`Máximo ${AI_MESSAGE_MAX} caracteres.`, 400)

  try {
    const session = await readSession(env, sessionId, user.id)
    if (!session) return jsonError('No existe esa conversación.', 404)
    if (Date.now() - Date.parse(session.updated_at) > SESSION_TTL_MS) return jsonError('La conversación caducó. Sorteen de nuevo.', 410)
    if (session.turns.length >= AI_TURNS_MAX * 2) return jsonError('Esta conversación ya es muy larga. Sorteen de nuevo.', 429)

    const profile = await readProfile(env, user.id)
    const provider = pickProvider(preferredOf(profile), availableProviders(env))
    if (!provider) return aiUnavailable('No hay ningún proveedor de IA configurado. Usen el sorteo al azar.')
    const members = await readMembers(env, user.id, profile)
    const [statuses, genres] = await Promise.all([readStatuses(env, members.map((member) => member.user_id)), readGenres(env)])
    // Se sigue con el JSON de la sesión (prefijo estable para la caché), pero lo que ya vieron u
    // ocultaron desde entonces se descarta y se le dice a la IA.
    const pooled = pooledStatuses(statuses, user.id, session.options.forTwo && members.length > 1)
    const { valid, horror } = currentlyValid(session.candidate_ids, genres, pooled)
    const refOf = (id: string) => `p${session.candidate_ids.indexOf(id) + 1}`
    const recommended = new Set(session.recommended)
    const prompt = turnPrompt({
      first: false,
      count: clampCount(session.options.count),
      userText: text,
      recommendedRefs: session.recommended.map(refOf),
      unavailableRefs: session.candidate_ids.filter((id) => !valid.has(id)).map(refOf),
    })
    const model = modelFor(env, provider)
    const outcome = await askAi(env, user.id, session.id, provider, model, session.context, session.messages, prompt)
    if (outcome instanceof Response) return outcome

    const picks = sanitizePicks({
      reply: outcome.reply,
      refs: session.candidate_ids,
      valid,
      horror,
      recommended,
      wanted: wantedPicks(false, clampCount(session.options.count), outcome.reply),
    })
    const turn = assistantTurn(outcome.reply, picks, provider, model)
    for (const pick of picks) recommended.add(pick.id)
    await updateSession(env, session.id, {
      messages: [...session.messages, { role: 'user', content: prompt }, { role: 'assistant', content: outcome.text }],
      turns: [...session.turns, { role: 'user', text }, turn],
      recommended: [...recommended],
      updated_at: new Date().toISOString(),
    })
    await recordUsage(env, user.id, session.id, provider, model, outcome.usage)
    const response: AiSorteoResponse = { sessionId: session.id, candidates: valid.size, turn, spend: await readSpend(env) }
    return json(response)
  } catch (error) {
    logError('ai message failed', error)
    return aiFailed('No se pudo continuar la conversación.')
  }
}

// ---------- Acceso ----------

/** Usuario autenticado y en la lista de Erbin y Vane; si no, la respuesta de error (401/403/503). */
export async function allowedUser(request: Request, env: AiSorteoEnv): Promise<AuthedUser | Response> {
  if (!env.SUPABASE_SERVICE_ROLE_KEY) return jsonError('Faltan secretos del Worker.', 503)
  const user = await authorizeUser(request, env)
  if (user instanceof Response) return user
  if (!isAiUser(user.id)) return jsonError('El sorteo con IA no está disponible para esta cuenta.', 403)
  return user
}

// ---------- Petición ----------

export function parseStartBody(value: unknown): { options: SorteoOptions; country: string | null } | { error: string } {
  if (!value || typeof value !== 'object') return { error: 'Faltan las opciones del sorteo.' }
  const record = value as Record<string, unknown>
  const raw = (record.options ?? {}) as Record<string, unknown>
  const genres = Array.isArray(raw.genres) ? raw.genres.filter((genre): genre is string => typeof genre === 'string' && genre.length <= 60).slice(0, 30) : []
  let maxRuntime: number | null = null
  if (typeof raw.maxRuntime === 'number' && Number.isFinite(raw.maxRuntime)) maxRuntime = Math.min(600, Math.max(30, Math.round(raw.maxRuntime)))
  const options: SorteoOptions = {
    forTwo: raw.forTwo !== false,
    genres,
    maxRuntime,
    includeBuy: raw.includeBuy === true,
    count: clampCount(raw.count),
    ai: true,
  }
  return { options, country: normalizeCountry(record.country) }
}

function normalizeCountry(value: unknown): string | null {
  return typeof value === 'string' && /^[A-Za-z]{2}$/.test(value) ? value.toUpperCase() : null
}

async function readBody(request: Request): Promise<unknown> {
  const text = await request.text()
  if (!text.trim()) return {}
  try {
    return JSON.parse(text) as unknown
  } catch {
    return null
  }
}

// ---------- IA ----------

async function askAi(
  env: AiSorteoEnv,
  userId: string,
  sessionId: string | null,
  provider: AiProvider,
  model: string,
  context: string,
  history: ApiMessage[],
  prompt: string,
): Promise<{ reply: AiRawReply; text: string; usage: AiUsage } | Response> {
  try {
    const result = await callAi({ provider, model, instructions: AI_INSTRUCTIONS, context, history, prompt, fetchImpl: env.fetchImpl }, env)
    const reply = parseRawReply(result.text)
    if (!reply) {
      await recordUsage(env, userId, sessionId, provider, model, result.usage).catch((error: unknown) => logError('ai usage failed', error))
      return aiFailed('La IA respondió algo que no se entiende. Prueben otra vez o usen el sorteo al azar.')
    }
    return { reply, text: result.text, usage: result.usage }
  } catch (error) {
    if (error instanceof AiError) {
      if (error.usage) await recordUsage(env, userId, sessionId, provider, model, error.usage).catch((inner: unknown) => logError('ai usage failed', inner))
      console.error(JSON.stringify({ message: 'ai call failed', provider, model, kind: error.kind, error: error.message.slice(0, 300) }))
      return error.kind === 'timeout'
        ? aiFailed('La IA tardó demasiado. Prueben otra vez o usen el sorteo al azar.', 504)
        : aiFailed('La IA no respondió bien. Prueben otra vez o usen el sorteo al azar.')
    }
    throw error
  }
}

function assistantTurn(reply: AiRawReply, picks: AiPick[], provider: AiProvider, model: string): Extract<AiTurn, { role: 'assistant' }> {
  const text = reply.mensaje || (picks.length > 0 ? 'Estas encajan con lo que pidieron.' : 'No encontré ninguna que encaje. Prueben a cambiar el pedido.')
  return { role: 'assistant', text, picks, provider, model }
}

function aiFailed(message: string, status = 502): Response {
  return json({ error: message, fallback: true }, status)
}

function aiUnavailable(message: string): Response {
  return json({ error: message, fallback: true, code: 'no_provider' }, 503)
}

// ---------- Base de datos ----------

async function readProfile(env: FilmsEnv, userId: string): Promise<ProfileRow | null> {
  const rows = await rest<ProfileRow[]>(
    env,
    `films_profiles?user_id=eq.${userId}&select=user_id,country,hide_horror,min_imdb,min_rt,household_id,display_name,ai_provider`,
    { method: 'GET' },
  )
  return rows?.[0] ?? null
}

async function readMembers(env: FilmsEnv, userId: string, profile: ProfileRow | null): Promise<Array<Pick<ProfileRow, 'user_id' | 'display_name'>>> {
  if (!profile?.household_id) return [{ user_id: userId, display_name: profile?.display_name ?? null }]
  const rows = await rest<Array<Pick<ProfileRow, 'user_id' | 'display_name'>>>(
    env,
    `films_profiles?household_id=eq.${profile.household_id}&select=user_id,display_name`,
    { method: 'GET' },
  )
  const members = rows ?? []
  return members.some((member) => member.user_id === userId) ? members : [{ user_id: userId, display_name: profile.display_name }, ...members]
}

async function readStatuses(env: FilmsEnv, userIds: string[]): Promise<UserStatus[]> {
  const rows = await restAll<UserStatus & { rating: number | string | null }>(
    env,
    `films_user_status?user_id=in.(${userIds.join(',')})&select=id,user_id,movie_id,status,rating,watched_at,created_at`,
  )
  return rows.map((row) => ({ ...row, rating: row.rating == null ? null : Number(row.rating) }))
}

type MovieRow = Omit<MovieDetails, 'availability'> & { films_availability: Availability[] | null }

async function readCatalog(env: FilmsEnv, country: string): Promise<MovieDetails[]> {
  const rows = await restAll<MovieRow>(
    env,
    `films_movies?select=${MOVIE_FIELDS},films_availability(${AVAILABILITY_FIELDS})&films_availability.country=eq.${country}`,
  )
  return rows.map(mapMovie)
}

export function mapMovie(row: MovieRow): MovieDetails {
  const { films_availability: availability, ...movie } = row
  const number = (value: unknown) => (value == null || value === '' ? null : Number(value))
  return {
    ...movie,
    genres: movie.genres ?? [],
    imdb_rating: number(movie.imdb_rating),
    rt_score: number(movie.rt_score),
    metascore: number(movie.metascore),
    tmdb_vote_average: number(movie.tmdb_vote_average),
    main_cast: Array.isArray(movie.main_cast) ? movie.main_cast : null,
    catalog_visible: movie.catalog_visible !== false,
    catalog_source: movie.catalog_source === 'cinema' ? 'cinema' : 'catalog',
    in_cinema: movie.in_cinema === true,
    availability: (availability ?? []).map((offer) => ({ ...offer, price_eur: number(offer.price_eur) })),
  }
}

async function readGenres(env: FilmsEnv): Promise<Map<string, Pick<MovieDetails, 'id' | 'genres'>>> {
  const rows = await restAll<{ id: string; genres: string[] | null }>(env, 'films_movies?select=id,genres')
  return new Map(rows.map((row) => [row.id, { id: row.id, genres: row.genres ?? [] }]))
}

async function readProviderNames(env: FilmsEnv): Promise<Record<string, string>> {
  const rows = await rest<Array<{ slug: string; name: string }>>(env, 'films_provider_names?select=slug,name', { method: 'GET' })
  return Object.fromEntries((rows ?? []).map((row) => [row.slug, row.name]))
}

const SESSION_FIELDS = 'id,user_id,options,country,candidate_ids,context,context_hash,messages,turns,recommended,created_at,updated_at'

async function readSession(env: FilmsEnv, id: string, userId: string): Promise<SessionRow | null> {
  // Solo su dueño: el filtro por user_id va en la consulta, no después.
  const rows = await rest<SessionRow[]>(env, `films_ai_sessions?id=eq.${id}&user_id=eq.${userId}&select=${SESSION_FIELDS}`, { method: 'GET' })
  return rows?.[0] ?? null
}

async function findSessionByHash(env: FilmsEnv, userId: string, hash: string): Promise<Pick<SessionRow, 'context' | 'candidate_ids'> | null> {
  const since = new Date(Date.now() - SESSION_TTL_MS).toISOString()
  const rows = await rest<Array<Pick<SessionRow, 'context' | 'candidate_ids'>>>(
    env,
    `films_ai_sessions?user_id=eq.${userId}&context_hash=eq.${hash}&created_at=gte.${encodeURIComponent(since)}&select=context,candidate_ids&order=created_at.desc&limit=1`,
    { method: 'GET' },
  )
  return rows?.[0] ?? null
}

async function insertSession(env: FilmsEnv, row: Omit<SessionRow, 'id'>): Promise<{ id: string }> {
  const rows = await rest<Array<{ id: string }>>(env, 'films_ai_sessions?select=id', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify(row),
  })
  const created = rows?.[0]
  if (!created) throw new Error('Supabase no devolvió la sesión creada.')
  return created
}

async function updateSession(env: FilmsEnv, id: string, patch: Partial<SessionRow>): Promise<void> {
  await rest(env, `films_ai_sessions?id=eq.${id}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(patch) })
}

async function purgeOldSessions(env: FilmsEnv, userId: string): Promise<void> {
  const before = new Date(Date.now() - SESSION_PURGE_DAYS * 24 * 60 * 60 * 1000).toISOString()
  await rest(env, `films_ai_sessions?user_id=eq.${userId}&updated_at=lt.${encodeURIComponent(before)}`, {
    method: 'DELETE',
    headers: { Prefer: 'return=minimal' },
  })
}

export function usageRow(userId: string, sessionId: string | null, provider: AiProvider, model: string, usage: AiUsage) {
  return {
    user_id: userId,
    session_id: sessionId,
    provider,
    model,
    input_tokens: usage.input,
    output_tokens: usage.output,
    cached_tokens: usage.cached,
    cache_write_tokens: usage.cacheWrite,
    cost_usd: costUsd(model, usage),
  }
}

async function recordUsage(env: FilmsEnv, userId: string, sessionId: string | null, provider: AiProvider, model: string, usage: AiUsage): Promise<void> {
  const row = usageRow(userId, sessionId, provider, model, usage)
  if (row.cost_usd == null) console.error(JSON.stringify({ message: 'ai model without price', model }))
  await rest(env, 'films_ai_usage', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(row) })
}

/** Gasto compartido: todas las filas, de Erbin y de Vane. */
async function readSpend(env: FilmsEnv): Promise<AiSpend> {
  const rows = await restAll<SpendRow>(env, 'films_ai_usage?select=id,provider,cost_usd,created_at')
  return summarizeSpend(rows)
}

async function statusFor(env: AiSorteoEnv, profile: ProfileRow | null): Promise<AiStatus> {
  const available = availableProviders(env)
  const preferred = preferredOf(profile)
  return { available, preferred, active: pickProvider(preferred, available), spend: await readSpend(env) }
}

// ---------- Utilidades ----------

function preferredOf(profile: ProfileRow | null): AiProvider | null {
  return isAiProvider(profile?.ai_provider) ? profile.ai_provider : null
}

function prefsOf(profile: ProfileRow | null): HousePrefs {
  if (!profile) return DEFAULT_PREFS
  const number = (value: number | string | null) => (value == null || value === '' ? null : Number(value))
  return {
    hideHorror: profile.hide_horror ?? DEFAULT_PREFS.hideHorror,
    minImdb: number(profile.min_imdb),
    minRt: number(profile.min_rt),
  }
}

/** Igual que la app: «los dos» une los estados del hogar; «solo yo», solo los propios. */
export function pooledStatuses(statuses: UserStatus[], userId: string, forTwo: boolean): UserStatus[] {
  const mine = statuses.filter((row) => row.user_id === userId)
  if (!forTwo) return mine
  return mergeHouseholdStatuses(mine, statuses.filter((row) => row.user_id !== userId))
}

function namesOf(members: Array<Pick<ProfileRow, 'user_id' | 'display_name'>>): Record<string, string> {
  return Object.fromEntries(members.map((member, index) => [member.user_id, member.display_name?.trim() || `Persona ${index + 1}`]))
}

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  })
}

function logError(message: string, error: unknown) {
  console.error(JSON.stringify({ message, error: error instanceof Error ? error.message.slice(0, 300) : 'unknown' }))
}
