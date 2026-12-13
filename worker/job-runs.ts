import type { Meter } from './budget'
import { rest, type FilmsEnv } from './db'
import { STALE_LOCK_MS, type HeavyJob, type JobName, type RunRow, type RunStatus } from './scheduler'

export type RunPatch = {
  status: Exclude<RunStatus, 'running'>
  finished_at: string
  duration_ms: number
  error?: string | null
  details?: Record<string, unknown> | null
}

export type RunRecord = RunRow & {
  id: string
  duration_ms: number | null
  error: string | null
  details: Record<string, unknown> | null
}

/** Todo lo que el despachador necesita de la base de datos. Se sustituye por una versión en memoria en los tests. */
export type JobStore = {
  expireStale(now: Date): Promise<number>
  relevantRuns(periods: Record<HeavyJob, string>): Promise<RunRow[]>
  /** null si otro proceso ya tiene el cerrojo de ese trabajo. */
  start(job: JobName, period: string, now: Date): Promise<string | null>
  finish(id: string, patch: RunPatch): Promise<void>
  record(row: { job: JobName; period_key: string; started_at: string } & RunPatch): Promise<void>
  purgeBefore(cutoff: Date): Promise<number>
}

const TABLE = 'films_job_runs'

/** Con `meter`, cada llamada a films_job_runs cuenta contra el presupuesto de la invocación. */
export function supabaseJobStore(env: FilmsEnv, meter?: Meter): JobStore {
  return {
    async expireStale(now) {
      const cutoff = new Date(now.getTime() - STALE_LOCK_MS).toISOString()
      const rows = await rest<{ id: string }[]>(env, `${TABLE}?status=eq.running&started_at=lt.${cutoff}&select=id`, {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({
          status: 'error',
          finished_at: now.toISOString(),
          error: 'Bloqueo caducado: la ejecución anterior no terminó en 15 minutos.',
        }),
      }, meter)
      return rows?.length ?? 0
    },
    async relevantRuns(periods) {
      const terms = (Object.keys(periods) as HeavyJob[]).map((job) => `and(job.eq.${job},period_key.eq.${periods[job]})`)
      terms.push('status.eq.running')
      const filter = encodeURIComponent(`(${terms.join(',')})`)
      return rest<RunRow[]>(
        env,
        `${TABLE}?select=job,period_key,status,started_at,finished_at&or=${filter}&order=started_at.desc&limit=300`,
        { method: 'GET' },
        meter,
      )
    },
    async start(job, period, now) {
      try {
        const rows = await rest<{ id: string }[]>(env, TABLE, {
          method: 'POST',
          headers: { Prefer: 'return=representation' },
          body: JSON.stringify({ job, period_key: period, status: 'running', started_at: now.toISOString() }),
        }, meter)
        return rows?.[0]?.id ?? null
      } catch (error) {
        if (error instanceof Error && /Supabase 409|23505/.test(error.message)) return null
        throw error
      }
    },
    async finish(id, patch) {
      await rest(env, `${TABLE}?id=eq.${id}`, {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify(patch),
      }, meter)
    },
    async record(row) {
      await rest(env, TABLE, {
        method: 'POST',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify(row),
      }, meter)
    },
    async purgeBefore(cutoff) {
      const rows = await rest<{ id: string }[]>(
        env,
        `${TABLE}?started_at=lt.${cutoff.toISOString()}&status=neq.running&select=id`,
        { method: 'DELETE', headers: { Prefer: 'return=representation' } },
        meter,
      )
      return rows?.length ?? 0
    },
  }
}

export async function lastRuns(env: FilmsEnv, limit = 50): Promise<RunRecord[]> {
  const safe = Math.min(Math.max(Math.trunc(limit) || 50, 1), 200)
  return rest<RunRecord[]>(
    env,
    `${TABLE}?select=id,job,period_key,status,started_at,finished_at,duration_ms,error,details&order=started_at.desc&limit=${safe}`,
    { method: 'GET' },
  )
}
