import { describe, expect, it } from 'vitest'
import {
  MAX_ATTEMPTS,
  MAX_PARTIALS,
  PARTIAL_GAP_MS,
  MINUTE,
  dayKey,
  isoWeekKey,
  monthKey,
  periodKeyFor,
  planHeavy,
  purgeCutoff,
  weekdayOfKey,
  type HeavyJob,
  type JobName,
  type RunRow,
  type RunStatus,
} from './scheduler'

const at = (iso: string) => new Date(iso)

function run(job: JobName, period: string, status: RunStatus, started: string, finishedAfterMin: number | null = 1): RunRow {
  const start = Date.parse(started)
  return {
    job,
    period_key: period,
    status,
    started_at: started,
    finished_at: status === 'running' || finishedAfterMin == null ? null : new Date(start + finishedAfterMin * MINUTE).toISOString(),
  }
}

/** Un mundo tranquilo: los tres trabajos pesados ya tienen su ok del periodo de `iso`, salvo los que se prueban. */
function settled(iso: string, ...except: HeavyJob[]): RunRow[] {
  return (['daily', 'weekly_refresh', 'purge'] as const)
    .filter((job) => !except.includes(job))
    .map((job) => run(job, periodKeyFor(job, at(iso)), 'ok', iso))
}

describe('claves de periodo', () => {
  it('semana ISO, incluidos los bordes de año', () => {
    expect(isoWeekKey(at('2026-12-08T10:00:00Z'))).toBe('2026-W50')
    expect(isoWeekKey(at('2026-12-07T06:00:00Z'))).toBe('2026-W50') // lunes
    expect(isoWeekKey(at('2026-12-13T23:59:00Z'))).toBe('2026-W50') // domingo
    expect(isoWeekKey(at('2026-12-14T00:00:00Z'))).toBe('2026-W51')
    expect(isoWeekKey(at('2027-01-01T12:00:00Z'))).toBe('2026-W53')
    expect(isoWeekKey(at('2024-12-30T12:00:00Z'))).toBe('2025-W01')
  })

  it('día, mes y día de la semana en UTC', () => {
    expect(dayKey(at('2026-12-08T18:00:00Z'))).toBe('2026-12-08')
    expect(monthKey(at('2026-12-08T18:00:00Z'))).toBe('2026-12')
    expect(weekdayOfKey('2026-12-06')).toBe(0)
    expect(weekdayOfKey('2026-12-11')).toBe(5)
    expect(weekdayOfKey('2026-12-12')).toBe(6)
  })

  it('la purga corta a tres meses', () => {
    expect(purgeCutoff(at('2026-12-08T10:30:00Z')).toISOString()).toBe('2026-09-08T10:30:00.000Z')
    expect(purgeCutoff(at('2026-02-10T00:00:00Z')).toISOString()).toBe('2025-11-10T00:00:00.000Z')
  })
})

describe('notificaciones diarias', () => {
  it('no tocan antes de las 18:00 UTC y sí desde las 18:00 hasta el final del día', () => {
    expect(planHeavy(at('2026-12-08T17:59:00Z'), settled('2026-12-08T17:59:00Z', 'daily'))).toBeNull()
    expect(planHeavy(at('2026-12-08T18:00:00Z'), settled('2026-12-08T18:00:00Z', 'daily'))?.job).toBe('daily')
    expect(planHeavy(at('2026-12-08T23:59:00Z'), settled('2026-12-08T23:59:00Z', 'daily'))).toMatchObject({
      job: 'daily',
      period_key: '2026-12-08',
    })
  })

  it('con un ok del día no se repiten', () => {
    expect(planHeavy(at('2026-12-08T18:10:00Z'), settled('2026-12-08T18:10:00Z'))).toBeNull()
  })

  it('nunca recuperan el día anterior pasada la medianoche', () => {
    // Ayer falló tres veces o nunca corrió: hoy a las 00:10 y a las 17:50 no hay nada que hacer.
    expect(planHeavy(at('2026-12-09T00:10:00Z'), settled('2026-12-09T00:10:00Z', 'daily'))).toBeNull()
    expect(planHeavy(at('2026-12-09T17:50:00Z'), settled('2026-12-09T17:50:00Z', 'daily'))).toBeNull()
    // Y a las 18:00 toca el periodo nuevo, no el viejo.
    expect(planHeavy(at('2026-12-09T18:00:00Z'), settled('2026-12-09T18:00:00Z', 'daily'))).toMatchObject({
      period_key: '2026-12-09',
    })
  })

  it('un tick tardío del mismo día recupera lo que falta', () => {
    expect(planHeavy(at('2026-12-08T21:40:00Z'), settled('2026-12-08T21:40:00Z', 'daily'))).toMatchObject({
      job: 'daily',
      attempt: 1,
    })
  })
})

describe('reintentos y cerrojo', () => {
  const base = '2026-12-08T18:00:00Z'

  it('tras un error espera 20 minutos y luego reintenta', () => {
    const rows = [...settled(base, 'daily'), run('daily', '2026-12-08', 'error', base, 1)]
    expect(planHeavy(at('2026-12-08T18:10:00Z'), rows)).toBeNull()
    expect(planHeavy(at('2026-12-08T18:20:00Z'), rows)).toBeNull()
    expect(planHeavy(at('2026-12-08T18:21:00Z'), rows)).toMatchObject({ job: 'daily', attempt: 2 })
  })

  it(`se rinde tras ${MAX_ATTEMPTS} errores en el periodo`, () => {
    const rows = [
      ...settled('2026-12-08T18:00:00Z', 'daily'),
      run('daily', '2026-12-08', 'error', '2026-12-08T18:00:00Z'),
      run('daily', '2026-12-08', 'error', '2026-12-08T18:30:00Z'),
      run('daily', '2026-12-08', 'error', '2026-12-08T19:00:00Z'),
    ]
    expect(planHeavy(at('2026-12-08T22:00:00Z'), rows)).toBeNull()
  })

  it('una ejecución en curso bloquea todos los trabajos pesados', () => {
    const rows = [...settled('2026-12-08T18:00:00Z', 'daily', 'weekly_refresh'), run('weekly_refresh', '2026-W50', 'running', '2026-12-08T17:55:00Z')]
    expect(planHeavy(at('2026-12-08T18:00:00Z'), rows)).toBeNull()
  })

  it('un cerrojo de más de 15 minutos caduca, cuenta como intento fallido y se puede reintentar', () => {
    const rows = [...settled('2026-12-08T18:00:00Z', 'daily'), run('daily', '2026-12-08', 'running', '2026-12-08T18:00:00Z')]
    expect(planHeavy(at('2026-12-08T18:14:00Z'), rows)).toBeNull()
    // 15 min de cerrojo + espera de reintento: a las 18:20 vuelve a tocar.
    expect(planHeavy(at('2026-12-08T18:20:00Z'), rows)).toMatchObject({ job: 'daily', attempt: 2 })
  })

  it('el cinema no cuenta como trabajo pesado ni bloquea', () => {
    const rows = [...settled('2026-12-08T18:00:00Z', 'daily'), run('cinema', '2026-12-08T18:00', 'running', '2026-12-08T18:00:00Z')]
    expect(planHeavy(at('2026-12-08T18:05:00Z'), rows)).toMatchObject({ job: 'daily' })
  })
})

describe('refresco semanal', () => {
  it('toca desde el lunes 06:00 UTC, no antes', () => {
    expect(planHeavy(at('2026-12-07T05:59:00Z'), settled('2026-12-07T05:59:00Z', 'weekly_refresh'))).toBeNull()
    expect(planHeavy(at('2026-12-07T06:00:00Z'), settled('2026-12-07T06:00:00Z', 'weekly_refresh'))).toMatchObject({
      job: 'weekly_refresh',
      period_key: '2026-W50',
    })
  })

  it('si el lunes falló, se recupera cualquier día de esa semana ISO, hasta el domingo', () => {
    expect(planHeavy(at('2026-12-10T12:00:00Z'), settled('2026-12-10T12:00:00Z', 'weekly_refresh'))).toMatchObject({ job: 'weekly_refresh' })
    expect(planHeavy(at('2026-12-13T12:00:00Z'), settled('2026-12-13T12:00:00Z', 'weekly_refresh'))).toMatchObject({ job: 'weekly_refresh' })
  })

  it('con un ok de la semana no vuelve a correr; el lunes siguiente, a las 00:00, tampoco hasta las 06:00', () => {
    const okWeek = run('weekly_refresh', '2026-W50', 'ok', '2026-12-07T06:00:00Z')
    expect(planHeavy(at('2026-12-11T12:00:00Z'), settled('2026-12-11T12:00:00Z'))).toBeNull()
    expect(planHeavy(at('2026-12-14T00:10:00Z'), [okWeek, ...settled('2026-12-14T00:10:00Z', 'weekly_refresh')])).toBeNull()
    expect(planHeavy(at('2026-12-14T06:00:00Z'), [okWeek, ...settled('2026-12-14T06:00:00Z', 'weekly_refresh')])).toMatchObject({
      period_key: '2026-W51',
    })
  })

  it('las tandas parciales se espacian 5 minutos: con el cron de 10, una tanda por tick', () => {
    expect(PARTIAL_GAP_MS).toBe(5 * MINUTE)
    const rows = [...settled('2026-12-07T06:00:00Z', 'weekly_refresh'), run('weekly_refresh', '2026-W50', 'partial', '2026-12-07T06:00:00Z', 1)]
    expect(planHeavy(at('2026-12-07T06:04:00Z'), rows)).toBeNull()
    expect(planHeavy(at('2026-12-07T06:10:00Z'), rows)).toMatchObject({ job: 'weekly_refresh', attempt: 2 })
  })

  it(`deja de lanzar tandas tras ${MAX_PARTIALS} parciales en la semana`, () => {
    const iso = '2026-12-07T06:00:00Z'
    const partials = Array.from({ length: MAX_PARTIALS }, () => run('weekly_refresh', '2026-W50', 'partial', iso, 1))
    expect(planHeavy(at('2026-12-07T20:00:00Z'), [...settled(iso, 'weekly_refresh'), ...partials])).toBeNull()
  })
})

describe('prioridad y purga mensual', () => {
  it('si coinciden, primero las notificaciones del día y al tick siguiente el semanal', () => {
    const iso = '2026-12-08T18:00:00Z'
    const rows = settled(iso, 'daily', 'weekly_refresh')
    expect(planHeavy(at(iso), rows)?.job).toBe('daily')
    const after = [...rows, run('daily', '2026-12-08', 'ok', iso)]
    expect(planHeavy(at('2026-12-08T18:10:00Z'), after)?.job).toBe('weekly_refresh')
  })

  it('la purga toca el día 1 a partir de las 03:00 UTC y una vez al mes', () => {
    expect(planHeavy(at('2026-12-01T02:59:00Z'), settled('2026-12-01T02:59:00Z', 'purge'))).toBeNull()
    const rows = settled('2026-12-01T03:00:00Z', 'purge')
    expect(planHeavy(at('2026-12-01T03:00:00Z'), rows)).toMatchObject({ job: 'purge', period_key: '2026-12' })
    const done = [...rows, run('purge', '2026-12', 'ok', '2026-12-01T03:00:00Z')]
    expect(planHeavy(at('2026-12-01T03:10:00Z'), done)).toBeNull()
  })
})
