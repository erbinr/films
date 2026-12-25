import { backfillMainCast } from './cast-backfill'
import { advanceCinema } from './cinema'
import { Budget, type Meter } from './budget'
import type { FilmsEnv } from './db'
import { refreshStale, type RefreshSummary } from './ingest'
import { supabaseJobStore, type JobStore } from './job-runs'
import { dispatchAvailabilityNotifications, dispatchCinemaWeek, dispatchDailyPicks } from './notify'
import type { ApnsEnv } from './apns'
import type { PushEnv } from './push'
import {
  periodKeyFor,
  planHeavy,
  purgeCutoff,
  weekdayOfKey,
  type HeavyJob,
  type JobName,
  type Plan,
} from './scheduler'

export const WEEKLY_STALE_DAYS = 6
export const WEEKLY_BATCH = 15
/**
 * Las llamadas del despachador a films_job_runs (caducar cerrojos, leer ejecuciones, cerrojo, cierre) comparten
 * invocación con el trabajo pesado: se cuentan en el mismo Budget. Pueden pasar del objetivo, nunca del límite duro.
 */
export function dispatcherMeter(budget: Budget): Meter {
  return { spend: () => budget.spendHard() }
}

export type HeavyOutcome = { status: 'ok' | 'partial'; details?: Record<string, unknown> }
export type CinemaOutcome = { meaningful: boolean; details?: Record<string, unknown> }

export type Handlers = {
  cinema: () => Promise<CinemaOutcome>
  daily: (day: string) => Promise<HeavyOutcome>
  weekly_refresh: () => Promise<HeavyOutcome>
  purge: (cutoff: Date) => Promise<HeavyOutcome>
}

export type TickDeps = {
  store: JobStore
  handlers: Handlers
  /**
   * Un tick = una invocación del Worker = un presupuesto de subrequests compartido.
   * Por defecto, si toca un trabajo pesado, el cinema espera al siguiente tick (10 minutos).
   */
  cinemaAlongsideHeavy?: boolean
  /** Reloj para marcar el fin y la duración de cada ejecución. En los tests es el reloj falso del tick. */
  clock?: () => number
  log?: (entry: Record<string, unknown>) => void
}

export type TickResult = { heavy: Plan | null; heavyStatus: 'ok' | 'partial' | 'error' | 'locked' | null; cinemaRan: boolean }

export async function runTick(deps: TickDeps, now: Date): Promise<TickResult> {
  const log = deps.log ?? (() => undefined)
  const result: TickResult = { heavy: null, heavyStatus: null, cinemaRan: false }

  let plan: Plan | null = null
  try {
    await deps.store.expireStale(now)
    const periods = {
      daily: periodKeyFor('daily', now),
      weekly_refresh: periodKeyFor('weekly_refresh', now),
      purge: periodKeyFor('purge', now),
    } satisfies Record<HeavyJob, string>
    plan = planHeavy(now, await deps.store.relevantRuns(periods))
  } catch (error) {
    // Sin registro no se lanza nada pesado (podría repetirse). El cinema sigue como siempre.
    log({ message: 'dispatcher log unavailable', error: messageOf(error) })
  }

  if (plan) {
    result.heavy = plan
    result.heavyStatus = await runHeavy(deps, plan, now, log)
  }
  if (!plan || deps.cinemaAlongsideHeavy) {
    result.cinemaRan = true
    await runCinema(deps, now, log)
  }
  return result
}

async function runHeavy(
  deps: TickDeps,
  plan: Plan,
  now: Date,
  log: (entry: Record<string, unknown>) => void,
): Promise<'ok' | 'partial' | 'error' | 'locked'> {
  const id = await deps.store.start(plan.job, plan.period_key, now)
  if (!id) {
    log({ message: 'job locked', job: plan.job, period: plan.period_key })
    return 'locked'
  }
  const clock = deps.clock ?? Date.now
  const started = clock()
  try {
    const outcome = await invoke(deps.handlers, plan, now)
    await finish(deps.store, clock, id, started, { status: outcome.status, details: outcome.details ?? null })
    log({ message: 'job finished', job: plan.job, period: plan.period_key, status: outcome.status, attempt: plan.attempt })
    return outcome.status
  } catch (error) {
    await finish(deps.store, clock, id, started, { status: 'error', error: messageOf(error).slice(0, 500) })
    log({ message: 'job failed', job: plan.job, period: plan.period_key, attempt: plan.attempt, error: messageOf(error) })
    return 'error'
  }
}

function invoke(handlers: Handlers, plan: Plan, now: Date): Promise<HeavyOutcome> {
  if (plan.job === 'daily') return handlers.daily(plan.period_key)
  if (plan.job === 'weekly_refresh') return handlers.weekly_refresh()
  return handlers.purge(purgeCutoff(now))
}

async function finish(
  store: JobStore,
  clock: () => number,
  id: string,
  startedMs: number,
  patch: { status: 'ok' | 'partial' | 'error'; error?: string; details?: Record<string, unknown> | null },
): Promise<void> {
  try {
    await store.finish(id, {
      status: patch.status,
      finished_at: new Date(clock()).toISOString(),
      duration_ms: Math.max(0, clock() - startedMs),
      error: patch.error ?? null,
      details: patch.details ?? null,
    })
  } catch (error) {
    console.error(JSON.stringify({ message: 'job log finish failed', error: messageOf(error) }))
  }
}

async function runCinema(deps: TickDeps, now: Date, log: (entry: Record<string, unknown>) => void): Promise<void> {
  const clock = deps.clock ?? Date.now
  const started = clock()
  const startedAt = now.toISOString()
  const period = now.toISOString().slice(0, 16) // minuto UTC
  try {
    const outcome = await deps.handlers.cinema()
    if (!outcome.meaningful) return
    await record(deps.store, clock, 'cinema', period, startedAt, started, { status: 'ok', details: outcome.details ?? null })
  } catch (error) {
    log({ message: 'cinema batch failed', error: messageOf(error) })
    await record(deps.store, clock, 'cinema', period, startedAt, started, { status: 'error', error: messageOf(error).slice(0, 500) })
  }
}

async function record(
  store: JobStore,
  clock: () => number,
  job: JobName,
  period: string,
  startedAt: string,
  startedMs: number,
  patch: { status: 'ok' | 'error'; error?: string; details?: Record<string, unknown> | null },
): Promise<void> {
  try {
    await store.record({
      job,
      period_key: period,
      started_at: startedAt,
      status: patch.status,
      finished_at: new Date(clock()).toISOString(),
      duration_ms: Math.max(0, clock() - startedMs),
      error: patch.error ?? null,
      details: patch.details ?? null,
    })
  } catch (error) {
    console.error(JSON.stringify({ message: 'job log record failed', error: messageOf(error) }))
  }
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : 'unknown'
}

// ---------- Cableado real ----------

export type DispatchEnv = FilmsEnv &
  PushEnv &
  ApnsEnv & {
    TMDB_READ_TOKEN: string
    OMDB_API_KEY?: string
    SERPAPI_KEY?: string
  }

export function realHandlers(env: DispatchEnv, budget: Budget = new Budget()): Handlers {
  return {
    async cinema() {
      const progress = await advanceCinema(env, { list: true })
      // subrequests = 1 es solo el guardia: no hubo nada que traer.
      return { meaningful: progress.subrequests > 1, details: { ...progress } }
    },
    async daily(day) {
      const weekday = weekdayOfKey(day) // 0 domingo, 5 viernes, 6 sábado, según el día del periodo y no según cuándo corre
      const availability = await dispatchAvailabilityNotifications(env)
      const details: Record<string, unknown> = { day, availability_sent: availability.sent }
      if (weekday === 0) details.cinema_week_sent = (await dispatchCinemaWeek(env, day)).sent
      if (weekday === 5 || weekday === 6) details.daily_picks_sent = (await dispatchDailyPicks(env, day)).sent
      try {
        const cast = await backfillMainCast(env)
        details.cast_filled = cast.filled
        details.cast_remaining = cast.remaining
      } catch (error) {
        details.cast_error = messageOf(error).slice(0, 200)
      }
      return { status: 'ok', details }
    },
    async weekly_refresh() {
      // Deja sitio para cerrar la ejecución en films_job_runs (finish) después de la tanda.
      const finish = budget.reserve(1, { hard: true })
      try {
        return weeklyOutcome(await refreshStale(env, WEEKLY_STALE_DAYS, WEEKLY_BATCH, { budget }))
      } finally {
        finish?.release()
      }
    },
    async purge(cutoff) {
      const deleted = await supabaseJobStore(env).purgeBefore(cutoff)
      return { status: 'ok', details: { deleted, older_than: cutoff.toISOString() } }
    },
  }
}

/**
 * Resultado de una tanda del refresco semanal. partial mientras quede cola (sin segunda consulta: el recuento viene con la lectura).
 * Si todas las intentadas fallaron, es un error (reintento a los 20 min). Una tanda cortada por límite sin nada hecho es partial.
 */
export function weeklyOutcome(summary: RefreshSummary): HeavyOutcome {
  // Si todo lo intentado falló y no fue solo por 404 (que ya salen de la cola), es un error de verdad.
  if (summary.failed > (summary.requeued ?? 0) && summary.processed === 0 && !summary.rate_limited && !summary.budget_exhausted) {
    const first = summary.results.find((item) => item.status === 'error')
    throw new Error(`Todas las fichas fallaron (${summary.failed}): ${first?.error ?? 'sin detalle'}`)
  }
  return {
    status: summary.remaining === 0 ? 'ok' : 'partial',
    details: {
      checked: summary.results.length,
      processed: summary.processed,
      failed: summary.failed,
      requeued: summary.requeued ?? 0,
      remaining: summary.remaining,
      subrequests: summary.subrequests,
      rate_limited: summary.rate_limited,
      budget_exhausted: summary.budget_exhausted,
      more: summary.remaining > 0,
    },
  }
}

export async function runScheduled(env: DispatchEnv, now = new Date()): Promise<TickResult | null> {
  if (!env.TMDB_READ_TOKEN || !env.SUPABASE_SERVICE_ROLE_KEY) {
    console.error(JSON.stringify({ message: 'dispatcher skipped', error: 'missing secrets' }))
    return null
  }
  // Un solo presupuesto por invocación: despachador + trabajo pesado.
  const budget = new Budget()
  return runTick(
    {
      store: supabaseJobStore(env, dispatcherMeter(budget)),
      handlers: realHandlers(env, budget),
      log: (entry) => console.log(JSON.stringify({ at: now.toISOString(), ...entry })),
    },
    now,
  )
}


export type RefreshLock = { id: string; store: JobStore; startedMs: number }

/**
 * Cerrojo del despachador para las llamadas manuales a /api/admin/refresh: una fila running de weekly_refresh
 * con un period_key propio. Si el cron (u otra llamada) está refrescando, no se solapan y no se pisa el diff.
 * Las dos llamadas a films_job_runs cuentan en `budget`. null si está ocupado.
 */
export async function acquireRefreshLock(env: FilmsEnv, budget: Budget, kind: string, now = new Date()): Promise<RefreshLock | null> {
  const store = supabaseJobStore(env, dispatcherMeter(budget))
  const id = await store.start('weekly_refresh', `manual-${kind}-${now.toISOString()}`, now)
  return id ? { id, store, startedMs: now.getTime() } : null
}

export async function releaseRefreshLock(
  lock: RefreshLock,
  patch: { status: 'ok' | 'partial' | 'error'; error?: string; details?: Record<string, unknown> | null },
): Promise<void> {
  await finish(lock.store, Date.now, lock.id, lock.startedMs, patch)
}
