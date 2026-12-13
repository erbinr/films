import { describe, expect, it, vi } from 'vitest'
import { Budget } from './budget'
import {
  WEEKLY_BATCH,
  dispatcherMeter,
  runTick,
  weeklyOutcome,
  type CinemaOutcome,
  type Handlers,
  type HeavyOutcome,
} from './dispatch'
import type { MovieResult, RefreshSummary } from './ingest'
import type { JobStore, RunPatch } from './job-runs'
import { MINUTE, STALE_LOCK_MS, periodKeyFor, type HeavyJob, type JobName, type RunRow } from './scheduler'

type Row = RunRow & { id: string; error: string | null; details: Record<string, unknown> | null }

/** Un mundo tranquilo: los tres trabajos pesados ya tienen su ok del periodo de `iso`, salvo los que se prueban. */
function settle(store: MemoryStore, iso: string, ...except: HeavyJob[]) {
  for (const job of ['daily', 'weekly_refresh', 'purge'] as const) {
    if (except.includes(job)) continue
    store.rows.push({
      id: `settled-${job}-${store.rows.length}`,
      job,
      period_key: periodKeyFor(job, new Date(iso)),
      status: 'ok',
      started_at: iso,
      finished_at: iso,
      error: null,
      details: null,
    })
  }
}

/** Base de datos en memoria con las mismas reglas de unicidad que films_job_runs. */
class MemoryStore implements JobStore {
  rows: Row[] = []
  failReads = false
  private next = 1

  async expireStale(now: Date) {
    let count = 0
    for (const row of this.rows) {
      if (row.status === 'running' && now.getTime() - Date.parse(row.started_at) >= STALE_LOCK_MS) {
        row.status = 'error'
        row.finished_at = now.toISOString()
        row.error = 'Bloqueo caducado'
        count += 1
      }
    }
    return count
  }
  async relevantRuns(periods: Record<HeavyJob, string>) {
    if (this.failReads) throw new Error('Supabase 500: tabla ausente')
    return this.rows.filter(
      (row) => row.status === 'running' || (row.job !== 'cinema' && periods[row.job as HeavyJob] === row.period_key),
    )
  }
  async start(job: JobName, period: string, now: Date) {
    if (this.rows.some((row) => row.job === job && row.status === 'running')) return null
    const id = `r${this.next++}`
    this.rows.push({ id, job, period_key: period, status: 'running', started_at: now.toISOString(), finished_at: null, error: null, details: null })
    return id
  }
  async finish(id: string, patch: RunPatch) {
    const row = this.rows.find((item) => item.id === id)
    if (!row) throw new Error('fila no encontrada')
    if (patch.status === 'ok' && this.rows.some((other) => other !== row && other.job === row.job && other.period_key === row.period_key && other.status === 'ok')) {
      throw new Error('Supabase 409: duplicate key')
    }
    Object.assign(row, { status: patch.status, finished_at: patch.finished_at, error: patch.error ?? null, details: patch.details ?? null })
  }
  async record(input: { job: JobName; period_key: string; started_at: string } & RunPatch) {
    this.rows.push({
      id: `r${this.next++}`,
      job: input.job,
      period_key: input.period_key,
      status: input.status,
      started_at: input.started_at,
      finished_at: input.finished_at,
      error: input.error ?? null,
      details: input.details ?? null,
    })
  }
  async purgeBefore(cutoff: Date) {
    const before = this.rows.length
    this.rows = this.rows.filter((row) => row.status === 'running' || Date.parse(row.started_at) >= cutoff.getTime())
    return before - this.rows.length
  }
}

function setup(overrides: Partial<Handlers> = {}) {
  const store = new MemoryStore()
  const handlers = {
    cinema: vi.fn(async (): Promise<CinemaOutcome> => ({ meaningful: false })),
    daily: vi.fn(async (): Promise<HeavyOutcome> => ({ status: 'ok', details: { sent: 2 } })),
    weekly_refresh: vi.fn(async (): Promise<HeavyOutcome> => ({ status: 'ok' })),
    purge: vi.fn(async (): Promise<HeavyOutcome> => ({ status: 'ok', details: { deleted: 0 } })),
    ...overrides,
  } satisfies Handlers
  const tick = (iso: string, extra: { cinemaAlongsideHeavy?: boolean } = {}) =>
    runTick({ store, handlers, clock: () => Date.parse(iso), ...extra }, new Date(iso))
  return { store, handlers, tick }
}

describe('runTick', () => {
  it('sin nada pendiente solo corre el cinema y no deja rastro si no hizo trabajo', async () => {
    const { store, handlers, tick } = setup()
    settle(store, '2026-12-08T11:00:00Z')
    const before = store.rows.length
    const quiet = await tick('2026-12-08T11:00:00Z')
    expect(quiet.heavy).toBeNull()
    expect(quiet.cinemaRan).toBe(true)
    expect(handlers.cinema).toHaveBeenCalledTimes(1)
    expect(store.rows).toHaveLength(before)
  })

  it('un tick con trabajo pesado deja el cinema para el siguiente (un solo trabajo pesado por tick)', async () => {
    const { store, handlers, tick } = setup()
    settle(store, '2026-12-08T18:00:00Z', 'daily')
    const heavy = await tick('2026-12-08T18:00:00Z')
    expect(heavy).toMatchObject({ heavy: { job: 'daily' }, heavyStatus: 'ok', cinemaRan: false })
    expect(handlers.cinema).not.toHaveBeenCalled()
    expect(handlers.daily).toHaveBeenCalledWith('2026-12-08')
    const next = await tick('2026-12-08T18:10:00Z')
    expect(next).toMatchObject({ heavy: null, cinemaRan: true })
    expect(handlers.daily).toHaveBeenCalledTimes(1)
    expect(store.rows.filter((row) => row.job === 'daily' && row.status === 'ok')).toHaveLength(1)
  })

  it('con cinemaAlongsideHeavy corre los dos, pero solo un pesado', async () => {
    const { store, handlers, tick } = setup()
    settle(store, '2026-12-08T18:00:00Z', 'daily', 'weekly_refresh')
    const result = await tick('2026-12-08T18:00:00Z', { cinemaAlongsideHeavy: true })
    expect(result.cinemaRan).toBe(true)
    expect(handlers.cinema).toHaveBeenCalledTimes(1)
    expect(handlers.daily.mock.calls.length + handlers.weekly_refresh.mock.calls.length).toBe(1)
  })

  it('error, espera de 20 minutos y reintento con éxito en el mismo día', async () => {
    let calls = 0
    const { store, handlers, tick } = setup({
      daily: vi.fn(async (): Promise<HeavyOutcome> => {
        calls += 1
        if (calls === 1) throw new Error('web push caído')
        return { status: 'ok' }
      }),
    })
    settle(store, '2026-12-08T18:00:00Z', 'daily')
    expect((await tick('2026-12-08T18:00:00Z')).heavyStatus).toBe('error')
    expect(store.rows.find((row) => row.job === 'daily')).toMatchObject({ status: 'error', error: 'web push caído' })
    expect((await tick('2026-12-08T18:10:00Z')).heavy).toBeNull() // aún dentro de la espera
    expect((await tick('2026-12-08T18:20:00Z')).heavyStatus).toBe('ok') // 20 minutos después, reintenta
    expect(handlers.daily).toHaveBeenCalledTimes(2)
    expect((await tick('2026-12-08T18:30:00Z')).heavy).toBeNull()
  })

  it('si el día se acaba sin éxito, no se envía "lo de ayer" y empieza el periodo nuevo', async () => {
    const { store, handlers, tick } = setup({ daily: vi.fn(async () => { throw new Error('caído') }) })
    settle(store, '2026-12-08T18:00:00Z', 'daily')
    await tick('2026-12-08T18:00:00Z')
    await tick('2026-12-08T18:30:00Z')
    await tick('2026-12-08T19:00:00Z')
    expect(handlers.daily).toHaveBeenCalledTimes(3)
    await tick('2026-12-08T23:50:00Z') // tres errores: se rinde
    await tick('2026-12-09T00:10:00Z')
    await tick('2026-12-09T12:00:00Z')
    expect(handlers.daily).toHaveBeenCalledTimes(3)
    await tick('2026-12-09T18:00:00Z')
    expect(handlers.daily).toHaveBeenCalledTimes(4)
    expect(handlers.daily).toHaveBeenLastCalledWith('2026-12-09')
  })

  it('domingo, viernes y sábado se deciden por el día del periodo, aunque el tick llegue tarde', async () => {
    const days: string[] = []
    const { store, tick } = setup({ daily: vi.fn(async (day: string) => { days.push(day); return { status: 'ok' as const } }) })
    settle(store, '2026-12-11T23:55:00Z', 'daily')
    await tick('2026-12-11T23:55:00Z') // viernes, tick tardío
    expect(days).toEqual(['2026-12-11'])
  })

  it('el semanal por tandas queda partial hasta que no quede nada y entonces pasa a ok', async () => {
    let batches = 0
    const { store, tick } = setup({
      weekly_refresh: vi.fn(async (): Promise<HeavyOutcome> => {
        batches += 1
        return { status: batches < 3 ? 'partial' : 'ok', details: { batch: batches } }
      }),
    })
    settle(store, '2026-12-07T06:00:00Z', 'weekly_refresh')
    expect((await tick('2026-12-07T06:00:00Z')).heavyStatus).toBe('partial')
    // Con PARTIAL_GAP_MS de 5 minutos, el tick siguiente (10 min) ya lleva otra tanda.
    expect((await tick('2026-12-07T06:10:00Z')).heavyStatus).toBe('partial')
    expect((await tick('2026-12-07T06:20:00Z')).heavyStatus).toBe('ok')
    const after = await tick('2026-12-07T06:30:00Z')
    expect(after.heavy).toBeNull()
    expect(after.cinemaRan).toBe(true)
    expect(store.rows.filter((row) => row.job === 'weekly_refresh' && row.id.startsWith('r')).map((row) => row.status)).toEqual([
      'partial',
      'partial',
      'ok',
    ])
  })

  it('solo registra el cinema cuando hizo trabajo o falló', async () => {
    const outcomes: Array<CinemaOutcome | Error> = [
      { meaningful: false },
      { meaningful: true, details: { phase: 'sessions' } },
      new Error('NOS no responde'),
    ]
    const { store, tick } = setup({
      cinema: vi.fn(async () => {
        const next = outcomes.shift()
        if (next instanceof Error) throw next
        return next ?? { meaningful: false }
      }),
    })
    settle(store, '2026-12-08T19:00:00Z')
    await tick('2026-12-08T19:00:00Z')
    await tick('2026-12-08T19:10:00Z')
    await tick('2026-12-08T19:20:00Z')
    const cinema = store.rows.filter((row) => row.job === 'cinema')
    expect(cinema.map((row) => row.status)).toEqual(['ok', 'error'])
    expect(cinema[1]?.error).toBe('NOS no responde')
  })

  it('si otro proceso tiene el cerrojo no se ejecuta el trabajo', async () => {
    const { store, handlers, tick } = setup()
    settle(store, '2026-12-08T18:00:00Z', 'daily')
    vi.spyOn(store, 'start').mockResolvedValueOnce(null)
    const result = await tick('2026-12-08T18:00:00Z')
    expect(result.heavyStatus).toBe('locked')
    expect(handlers.daily).not.toHaveBeenCalled()
  })

  it('un cerrojo olvidado caduca a los 15 minutos, cuenta como intento y se reintenta tras la espera', async () => {
    const { store, handlers, tick } = setup()
    settle(store, '2026-12-08T18:00:00Z', 'daily')
    store.rows.push({ id: 'b', job: 'daily', period_key: '2026-12-08', status: 'running', started_at: '2026-12-08T18:00:00Z', finished_at: null, error: null, details: null })
    expect((await tick('2026-12-08T18:10:00Z')).heavy).toBeNull() // sigue en curso
    expect((await tick('2026-12-08T18:20:00Z')).heavy).toBeNull() // caducado ahora, espera de reintento
    expect(store.rows.find((row) => row.id === 'b')?.status).toBe('error')
    expect((await tick('2026-12-08T18:40:00Z')).heavyStatus).toBe('ok')
    expect(handlers.daily).toHaveBeenCalledTimes(1)
  })

  it('si el registro no responde, no lanza nada pesado pero el cinema sigue', async () => {
    const { store, handlers, tick } = setup()
    store.failReads = true
    const result = await tick('2026-12-08T18:00:00Z')
    expect(result).toMatchObject({ heavy: null, cinemaRan: true })
    expect(handlers.daily).not.toHaveBeenCalled()
    expect(handlers.cinema).toHaveBeenCalledTimes(1)
  })

  it('la purga mensual borra lo anterior a tres meses, se registra a sí misma y no se repite', async () => {
    const { store, handlers, tick } = setup()
    handlers.purge.mockImplementation(async (cutoff: Date) => ({ status: 'ok' as const, details: { deleted: await store.purgeBefore(cutoff) } }))
    settle(store, '2026-12-01T03:00:00Z', 'purge')
    store.rows.push(
      { id: 'old', job: 'daily', period_key: '2026-08-01', status: 'ok', started_at: '2026-08-01T18:00:00Z', finished_at: '2026-08-01T18:01:00Z', error: null, details: null },
      { id: 'new', job: 'daily', period_key: '2026-10-01', status: 'ok', started_at: '2026-10-01T18:00:00Z', finished_at: '2026-10-01T18:01:00Z', error: null, details: null },
    )
    const result = await tick('2026-12-01T03:00:00Z')
    expect(result.heavy?.job).toBe('purge')
    expect((handlers.purge.mock.calls[0]?.[0] as Date).toISOString()).toBe('2026-09-01T03:00:00.000Z')
    expect(store.rows.some((row) => row.id === 'old')).toBe(false)
    expect(store.rows.some((row) => row.id === 'new')).toBe(true)
    expect(store.rows.find((row) => row.job === 'purge' && row.id.startsWith('r'))).toMatchObject({ status: 'ok', period_key: '2026-12', details: { deleted: 1 } })
    expect((await tick(new Date(Date.parse('2026-12-01T03:00:00Z') + 10 * MINUTE).toISOString())).heavy).toBeNull()
  })
})

describe('refresco semanal: tanda y presupuesto', () => {
  const result = (status: MovieResult['status']): MovieResult => ({
    status,
    input: { tmdb_id: 1 },
    tmdb_id: 1,
    movie_id: 'm',
    title: 'T',
    availability: [],
    suggestion: null,
    error: status === 'upserted' ? null : 'TMDB respondió 404 en /movie/1',
  })
  const summary = (patch: Partial<RefreshSummary>): RefreshSummary => ({
    processed: 0,
    failed: 0,
    remaining: 0,
    subrequests: 0,
    rate_limited: false,
    budget_exhausted: false,
    results: [],
    ...patch,
  })

  it('tandas de 15; las llamadas del despachador cuentan en el mismo presupuesto y nunca pasan del límite duro', () => {
    expect(WEEKLY_BATCH).toBe(15)
    const budget = new Budget({ limit: 3, target: 1 })
    const meter = dispatcherMeter(budget)
    meter.spend()
    meter.spend() // por encima del objetivo: el cierre de la ejecución tiene que poder escribirse
    meter.spend()
    expect(budget.used).toBe(3)
    expect(() => meter.spend()).toThrow()
  })

  it('partial mientras quede cola y ok cuando remaining llega a 0, sin segunda consulta', () => {
    expect(weeklyOutcome(summary({ processed: 15, remaining: 98, results: Array(15).fill(result('upserted')) })).status).toBe('partial')
    const done = weeklyOutcome(summary({ processed: 8, remaining: 0, results: Array(8).fill(result('upserted')) }))
    expect(done).toMatchObject({ status: 'ok', details: { processed: 8, remaining: 0, more: false } })
  })

  it('si todas las intentadas dieron 404, ya salieron de la cola: no es un error', () => {
    expect(weeklyOutcome(summary({ failed: 2, requeued: 2, remaining: 0, results: [result('error'), result('error')] })).status).toBe('ok')
  })

  it('si todas fallan es un error (reintento a los 20 min); si TMDB limitó, es partial', () => {
    expect(() => weeklyOutcome(summary({ failed: 2, remaining: 2, results: [result('error'), result('error')] }))).toThrow(/Todas las fichas fallaron \(2\)/)
    expect(weeklyOutcome(summary({ failed: 1, remaining: 5, rate_limited: true, results: [result('error'), result('skipped')] })).status).toBe('partial')
    expect(weeklyOutcome(summary({ failed: 1, remaining: 5, budget_exhausted: true, results: [result('error'), result('skipped')] })).details).toMatchObject({
      budget_exhausted: true,
      rate_limited: false,
    })
  })
})
