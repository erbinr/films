// Diario de visionados (films_watch_events): de aquí sale el wrapped del año.
// Un visionado se apunta solo cuando quien marca dice que la vio (hoy u otro día);
// cambiar la nota o marcar algo visto hace tiempo no lo apunta.

export type WatchVenue = 'home' | 'cinema'

export type WatchLog = {
  /** Lo genera el cliente: así reenviarlo tras un corte de red no lo duplica. */
  id: string
  userId: string
  movieId: string
  /** Día del visionado, AAAA-MM-DD en hora de Lisboa. */
  watchedOn: string
  venue: WatchVenue
  cinemaName: string | null
  /** Mismo valor para quienes la vieron juntos. Null si la vio solo quien marca. */
  sessionId: string | null
  /** Otros miembros del hogar a los que también se les apunta («la vimos juntos»). */
  members: string[]
}

export type WatchPlan = {
  watchedOn: string
  venue?: WatchVenue
  cinemaName?: string | null
}

const DAY = /^\d{4}-\d{2}-\d{2}$/

export function isDay(value: string): boolean {
  if (!DAY.test(value)) return false
  const date = new Date(`${value}T12:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

// No se puede apuntar un visionado en el futuro: si llega una fecha posterior a hoy, se queda en hoy.
export function clampDay(value: string, today: string): string {
  if (!isDay(value)) return today
  return value > today ? today : value
}

// Fecha para watched_at de films_user_status: si es hoy, la hora real; si es otro día, mediodía de ese día.
export function watchedAtFor(watchedOn: string, today: string, now = new Date()): string {
  return watchedOn === today ? now.toISOString() : `${watchedOn}T12:00:00.000Z`
}

export function buildWatchLog(input: {
  userId: string
  movieId: string
  plan: WatchPlan
  members: string[]
  today: string
  newId?: () => string
}): WatchLog {
  const newId = input.newId ?? (() => crypto.randomUUID())
  const members = [...new Set(input.members.filter((id) => id && id !== input.userId))]
  const venue = input.plan.venue ?? 'home'
  return {
    id: newId(),
    userId: input.userId,
    movieId: input.movieId,
    watchedOn: clampDay(input.plan.watchedOn, input.today),
    venue,
    cinemaName: venue === 'cinema' ? input.plan.cinemaName?.trim() || null : null,
    sessionId: members.length > 0 ? newId() : null,
    members,
  }
}

// Cola sin conexión: cada visionado es uno distinto (no se pisan entre sí), solo se evita repetir el mismo id.
export function enqueueWatch(queue: WatchLog[], log: WatchLog): WatchLog[] {
  return [...queue.filter((item) => item.id !== log.id), log]
}

export function formatWatchDay(watchedOn: string, today: string): string {
  if (watchedOn === today) return 'hoy'
  const yesterday = new Date(`${today}T12:00:00Z`)
  yesterday.setUTCDate(yesterday.getUTCDate() - 1)
  if (watchedOn === yesterday.toISOString().slice(0, 10)) return 'ayer'
  const date = new Date(`${watchedOn}T12:00:00Z`)
  const sameYear = watchedOn.slice(0, 4) === today.slice(0, 4)
  return `el ${new Intl.DateTimeFormat('es-ES', {
    day: 'numeric',
    month: 'short',
    ...(sameYear ? {} : { year: 'numeric' }),
    timeZone: 'UTC',
  }).format(date)}`
}
