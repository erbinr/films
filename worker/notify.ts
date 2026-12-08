import { readCinemaPublic } from './cinema'
import { rest, type FilmsEnv } from './db'
import { lisbonToday } from './cinema-sync'
import { sendWebPush, vapidReady, type PushEnv, type PushPayload, type StoredSubscription } from './push'

type ProfileRow = {
  user_id: string
  country: string
  notify_arrivals: boolean
  notify_departures: boolean
  notify_cinema_week: boolean
  notify_daily_picks: boolean
  notify_cinema_opt_in: boolean
}

type ChangeRow = {
  id: string
  movie_id: string
  country: string
  provider: string
  type: string
  change: 'arrived' | 'left'
  detected_at: string
}

type StatusRow = { user_id: string; movie_id: string; status: string }

export async function dispatchAvailabilityNotifications(env: FilmsEnv & PushEnv): Promise<{ sent: number }> {
  if (!vapidReady(env)) return { sent: 0 }
  const since = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString()
  const [profiles, subscriptions, changes] = await Promise.all([
    listProfiles(env),
    listSubscriptions(env),
    rest<ChangeRow[]>(
      env,
      `films_availability_changes?select=id,movie_id,country,provider,type,change,detected_at&detected_at=gte.${since}&order=detected_at.desc&limit=400`,
      { method: 'GET' },
    ),
  ])
  if (changes.length === 0 || subscriptions.length === 0) return { sent: 0 }
  const movieIds = [...new Set(changes.map((row) => row.movie_id))]
  const [watchlists, movies, sentKeys] = await Promise.all([
    rest<StatusRow[]>(
      env,
      `films_user_status?select=user_id,movie_id,status&status=eq.watchlist&movie_id=in.(${movieIds.join(',')})`,
      { method: 'GET' },
    ),
    rest<{ id: string; title: string; title_es: string | null }[]>(
      env,
      `films_movies?select=id,title,title_es&id=in.(${movieIds.join(',')})`,
      { method: 'GET' },
    ),
    listSent(env, ['arrival', 'departure']),
  ])
  const titles = new Map(movies.map((row) => [row.id, row.title_es || row.title]))
  const names = await providerNames(env, [...new Set(changes.map((row) => row.provider))])
  const wanted = new Set(watchlists.map((row) => `${row.user_id}:${row.movie_id}`))
  const byUser = groupSubs(subscriptions)
  let sent = 0
  const logs: Array<{ user_id: string; kind: string; dedupe_key: string }> = []
  const gone: string[] = []
  for (const profile of profiles) {
    const subs = byUser.get(profile.user_id) ?? []
    if (subs.length === 0) continue
    const relevant = changes.filter((row) => row.country === profile.country && wanted.has(`${profile.user_id}:${row.movie_id}`))
    for (const change of relevant) {
      const kind = change.change === 'arrived' ? 'arrival' : 'departure'
      if (kind === 'arrival' && !profile.notify_arrivals) continue
      if (kind === 'departure' && !profile.notify_departures) continue
      const key = change.id
      if (sentKeys.has(`${profile.user_id}:${kind}:${key}`)) continue
      const title = titles.get(change.movie_id) ?? 'Una película'
      const provider = names.get(change.provider) ?? change.provider
      const payload: PushPayload =
        kind === 'arrival'
          ? {
              title: 'Llegó a tu lista',
              body: `${title} ya está en ${provider}.`,
              url: `/pelicula/${change.movie_id}`,
              tag: `arrival-${change.movie_id}`,
            }
          : {
              title: 'Ya no está',
              body: `${title} ha salido de ${provider} en tu país. No tenemos fecha de salida anticipada; te avisamos en cuanto desaparece.`,
              url: `/pelicula/${change.movie_id}`,
              tag: `departure-${change.movie_id}`,
            }
      const result = await sendToUser(env, subs, payload, gone)
      if (result) {
        sent += 1
        logs.push({ user_id: profile.user_id, kind, dedupe_key: key })
      }
    }
  }
  await commit(env, logs, gone)
  return { sent }
}

export async function dispatchCinemaWeek(env: FilmsEnv & PushEnv, day: string = lisbonToday()): Promise<{ sent: number }> {
  if (!vapidReady(env)) return { sent: 0 }
  const programme = await readCinemaPublic(env)
  const today = day
  const weekStart = mondayOnOrBefore(today)
  const weekEnd = shiftDate(weekStart, 6)
  const premieres = programme.films.filter((film) => {
    const first = film.sessions.map((session) => session.date).sort()[0]
    return first != null && first >= weekStart && first <= weekEnd
  })
  const names = (premieres.length > 0 ? premieres : programme.films)
    .slice(0, 4)
    .map((film) => film.movie?.title_es || film.movie?.title || film.nos_title)
  if (names.length === 0) return { sent: 0 }
  const weekKey = weekStart
  const already = await listSent(env, ['cinema_week'])
  const [profiles, subscriptions] = await Promise.all([listProfiles(env), listSubscriptions(env)])
  const byUser = groupSubs(subscriptions)
  const gone: string[] = []
  const logs: Array<{ user_id: string; kind: string; dedupe_key: string }> = []
  let sent = 0
  const body =
    premieres.length > 0
      ? `Esta semana en Forum Madeira: ${names.join(', ')}.`
      : `Cartel de Forum Madeira: ${names.join(', ')}.`
  for (const profile of profiles) {
    const eligible = profile.country === 'PT' || profile.notify_cinema_opt_in
    if (!eligible || !profile.notify_cinema_week) continue
    if (already.has(`${profile.user_id}:cinema_week:${weekKey}`)) continue
    const subs = byUser.get(profile.user_id) ?? []
    if (subs.length === 0) continue
    const ok = await sendToUser(
      env,
      subs,
      { title: 'Cinema esta semana', body, url: '/cinema', tag: `cinema-${weekKey}` },
      gone,
    )
    if (ok) {
      sent += 1
      logs.push({ user_id: profile.user_id, kind: 'cinema_week', dedupe_key: weekKey })
    }
  }
  await commit(env, logs, gone)
  return { sent }
}

export async function dispatchDailyPicks(env: FilmsEnv & PushEnv, day: string = lisbonToday()): Promise<{ sent: number }> {
  if (!vapidReady(env)) return { sent: 0 }
  const today = day
  const suggestions = await rest<{ movie_id: string; position: number; reason: string }[]>(
    env,
    `films_daily_suggestions?select=movie_id,position,reason&date=eq.${today}&order=position.asc`,
    { method: 'GET' },
  )
  if (suggestions.length === 0) return { sent: 0 }
  const movieIds = suggestions.map((row) => row.movie_id)
  const [movies, availability, profiles, subscriptions, already] = await Promise.all([
    rest<{ id: string; title: string; title_es: string | null }[]>(
      env,
      `films_movies?select=id,title,title_es&id=in.(${movieIds.join(',')})`,
      { method: 'GET' },
    ),
    rest<{ movie_id: string; country: string; provider: string }[]>(
      env,
      `films_availability?select=movie_id,country,provider&movie_id=in.(${movieIds.join(',')})`,
      { method: 'GET' },
    ),
    listProfiles(env),
    listSubscriptions(env),
    listSent(env, ['daily_picks']),
  ])
  const titles = new Map(movies.map((row) => [row.id, row.title_es || row.title]))
  const available = new Set(availability.map((row) => `${row.country}:${row.movie_id}`))
  const byUser = groupSubs(subscriptions)
  const gone: string[] = []
  const logs: Array<{ user_id: string; kind: string; dedupe_key: string }> = []
  let sent = 0
  for (const profile of profiles) {
    if (!profile.notify_daily_picks) continue
    if (already.has(`${profile.user_id}:daily_picks:${today}`)) continue
    const subs = byUser.get(profile.user_id) ?? []
    if (subs.length === 0) continue
    const picks = suggestions
      .filter((row) => available.has(`${profile.country}:${row.movie_id}`))
      .slice(0, 3)
    if (picks.length === 0) continue
    const names = picks.map((row) => titles.get(row.movie_id) ?? 'una película')
    const ok = await sendToUser(
      env,
      subs,
      {
        title: 'Para ver hoy',
        body: names.length === 1 ? `Hoy te recomendamos ${names[0]}.` : `Hoy te recomendamos: ${names.join(', ')}.`,
        url: '/',
        tag: `picks-${today}`,
      },
      gone,
    )
    if (ok) {
      sent += 1
      logs.push({ user_id: profile.user_id, kind: 'daily_picks', dedupe_key: today })
    }
  }
  await commit(env, logs, gone)
  return { sent }
}

export async function sendTestNotification(
  env: FilmsEnv & PushEnv,
  userId: string,
): Promise<{ sent: number }> {
  if (!vapidReady(env)) throw new Error('Faltan las claves VAPID del Worker.')
  const subscriptions = (await listSubscriptions(env)).filter((row) => row.user_id === userId)
  if (subscriptions.length === 0) throw new Error('Este dispositivo no está suscrito todavía.')
  const gone: string[] = []
  const ok = await sendToUser(
    env,
    subscriptions,
    {
      title: 'Films te avisa',
      body: 'Si lees esto, los avisos llegan a este dispositivo.',
      url: '/ajustes',
      tag: 'test',
    },
    gone,
  )
  await commit(env, ok ? [{ user_id: userId, kind: 'test', dedupe_key: new Date().toISOString() }] : [], gone)
  return { sent: ok ? 1 : 0 }
}

async function listProfiles(env: FilmsEnv): Promise<ProfileRow[]> {
  return rest<ProfileRow[]>(
    env,
    'films_profiles?select=user_id,country,notify_arrivals,notify_departures,notify_cinema_week,notify_daily_picks,notify_cinema_opt_in',
    { method: 'GET' },
  )
}

async function listSubscriptions(env: FilmsEnv): Promise<StoredSubscription[]> {
  return rest<StoredSubscription[]>(env, 'films_push_subscriptions?select=id,user_id,endpoint,p256dh,auth', {
    method: 'GET',
  })
}

async function listSent(env: FilmsEnv, kinds: string[]): Promise<Set<string>> {
  const rows = await rest<{ user_id: string; kind: string; dedupe_key: string }[]>(
    env,
    `films_notification_log?select=user_id,kind,dedupe_key&kind=in.(${kinds.join(',')})&sent_at=gte.${new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString()}`,
    { method: 'GET' },
  )
  return new Set(rows.map((row) => `${row.user_id}:${row.kind}:${row.dedupe_key}`))
}

async function providerNames(env: FilmsEnv, slugs: string[]): Promise<Map<string, string>> {
  if (slugs.length === 0) return new Map()
  const rows = await rest<{ slug: string; name: string }[]>(
    env,
    `films_provider_names?select=slug,name&slug=in.(${slugs.join(',')})`,
    { method: 'GET' },
  )
  return new Map(rows.map((row) => [row.slug, row.name]))
}

function groupSubs(rows: StoredSubscription[]): Map<string, StoredSubscription[]> {
  const map = new Map<string, StoredSubscription[]>()
  for (const row of rows) {
    const list = map.get(row.user_id) ?? []
    list.push(row)
    map.set(row.user_id, list)
  }
  return map
}

async function sendToUser(
  env: PushEnv,
  subscriptions: StoredSubscription[],
  payload: PushPayload,
  gone: string[],
): Promise<boolean> {
  let ok = false
  for (const subscription of subscriptions) {
    const result = await sendWebPush(env, subscription, payload)
    if (result === 'ok') ok = true
    if (result === 'gone') gone.push(subscription.id)
  }
  return ok
}

async function commit(
  env: FilmsEnv,
  logs: Array<{ user_id: string; kind: string; dedupe_key: string }>,
  gone: string[],
): Promise<void> {
  if (logs.length > 0) {
    await rest(env, 'films_notification_log', {
      method: 'POST',
      headers: { Prefer: 'return=minimal,resolution=ignore-duplicates' },
      body: JSON.stringify(logs),
    })
  }
  if (gone.length > 0) {
    await rest(env, `films_push_subscriptions?id=in.(${gone.join(',')})`, {
      method: 'DELETE',
      headers: { Prefer: 'return=minimal' },
    })
  }
}

function mondayOnOrBefore(iso: string): string {
  const [year, month, day] = iso.split('-').map(Number)
  const date = new Date(Date.UTC(year, (month ?? 1) - 1, day ?? 1, 12))
  const weekday = date.getUTCDay() // 0 Sun
  const delta = weekday === 0 ? 6 : weekday - 1
  date.setUTCDate(date.getUTCDate() - delta)
  return date.toISOString().slice(0, 10)
}

function shiftDate(iso: string, days: number): string {
  const [year, month, day] = iso.split('-').map(Number)
  const date = new Date(Date.UTC(year, (month ?? 1) - 1, day ?? 1, 12))
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}
