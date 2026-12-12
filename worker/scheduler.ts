// Lógica pura del despachador: qué trabajo toca en este tick. Sin red, sin reloj propio (siempre recibe `now`).

export type JobName = 'cinema' | 'weekly_refresh' | 'daily' | 'purge'
export type HeavyJob = Exclude<JobName, 'cinema'>
export type RunStatus = 'running' | 'ok' | 'error' | 'partial'

export type RunRow = {
  job: JobName
  period_key: string
  status: RunStatus
  started_at: string
  finished_at: string | null
}

export type Plan = { job: HeavyJob; period_key: string; attempt: number }

export const MINUTE = 60_000
export const STALE_LOCK_MS = 15 * MINUTE
export const RETRY_BACKOFF_MS = 20 * MINUTE
/** Entre tandas del refresco semanal: con el cron de 10 min, cada tick siguiente lleva una tanda. */
export const PARTIAL_GAP_MS = 5 * MINUTE
export const MAX_ATTEMPTS = 3
export const MAX_PARTIALS = 40
export const KEEP_MONTHS = 3

// Orden de prioridad cuando varios trabajos están pendientes a la vez: lo que caduca antes, primero.
export const HEAVY_ORDER: readonly HeavyJob[] = ['daily', 'weekly_refresh', 'purge']

const pad = (value: number) => String(value).padStart(2, '0')

export function dayKey(now: Date): string {
  return `${now.getUTCFullYear()}-${pad(now.getUTCMonth() + 1)}-${pad(now.getUTCDate())}`
}

export function monthKey(now: Date): string {
  return `${now.getUTCFullYear()}-${pad(now.getUTCMonth() + 1)}`
}

/** Día de la semana de una clave AAAA-MM-DD: 0 = domingo … 6 = sábado. */
export function weekdayOfKey(key: string): number {
  const [year, month, day] = key.split('-').map(Number)
  return new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1, 12)).getUTCDay()
}

export function isoWeekKey(now: Date): string {
  const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
  const weekday = date.getUTCDay() || 7
  date.setUTCDate(date.getUTCDate() + 4 - weekday) // jueves de esta semana ISO
  const yearStart = Date.UTC(date.getUTCFullYear(), 0, 1)
  const week = Math.ceil(((date.getTime() - yearStart) / 86_400_000 + 1) / 7)
  return `${date.getUTCFullYear()}-W${pad(week)}`
}

/** Lunes 00:00 UTC de la semana ISO de `now`. */
function mondayStart(now: Date): number {
  const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
  const weekday = date.getUTCDay() || 7
  date.setUTCDate(date.getUTCDate() - (weekday - 1))
  return date.getTime()
}

export function periodKeyFor(job: HeavyJob, now: Date): string {
  if (job === 'daily') return dayKey(now)
  if (job === 'weekly_refresh') return isoWeekKey(now)
  return monthKey(now)
}

/** Instante (ms UTC) a partir del cual el trabajo del periodo actual ya toca. */
export function dueAt(job: HeavyJob, now: Date): number {
  if (job === 'daily') return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 18)
  if (job === 'weekly_refresh') return mondayStart(now) + 6 * 60 * MINUTE
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 3)
}

export function purgeCutoff(now: Date): Date {
  return new Date(
    Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth() - KEEP_MONTHS,
      now.getUTCDate(),
      now.getUTCHours(),
      now.getUTCMinutes(),
      now.getUTCSeconds(),
    ),
  )
}

function startedMs(row: RunRow): number {
  return Date.parse(row.started_at)
}

function isStaleRunning(row: RunRow, now: Date): boolean {
  return row.status === 'running' && now.getTime() - startedMs(row) >= STALE_LOCK_MS
}

function endedMs(row: RunRow): number {
  const finished = row.finished_at ? Date.parse(row.finished_at) : NaN
  return Number.isFinite(finished) ? finished : startedMs(row)
}

/**
 * Decide el único trabajo pesado de este tick, o ninguno.
 * `runs` debe traer las filas de los periodos actuales de cada trabajo y todas las que estén en 'running'.
 */
export function planHeavy(now: Date, runs: readonly RunRow[]): Plan | null {
  const heavy = runs.filter((row) => row.job !== 'cinema')
  if (heavy.some((row) => row.status === 'running' && !isStaleRunning(row, now))) return null

  for (const job of HEAVY_ORDER) {
    if (now.getTime() < dueAt(job, now)) continue
    const period = periodKeyFor(job, now)
    const rows = heavy.filter((row) => row.job === job && row.period_key === period)
    if (rows.some((row) => row.status === 'ok')) continue
    const failures = rows.filter((row) => row.status === 'error' || isStaleRunning(row, now))
    const partials = rows.filter((row) => row.status === 'partial')
    if (failures.length >= MAX_ATTEMPTS || partials.length >= MAX_PARTIALS) continue
    const lastFailure = Math.max(0, ...failures.map(endedMs))
    if (failures.length > 0 && now.getTime() - lastFailure < RETRY_BACKOFF_MS) continue
    const lastPartial = Math.max(0, ...partials.map(endedMs))
    if (partials.length > 0 && now.getTime() - lastPartial < PARTIAL_GAP_MS) continue
    return { job, period_key: period, attempt: rows.length + 1 }
  }
  return null
}
