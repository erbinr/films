// Presupuesto de subrequests de una invocación del Worker.
// En Cloudflare Free cada invocación puede hacer como máximo 50 peticiones salientes (TMDB, OMDb y Supabase cuentan igual).
// El Budget lleva la cuenta, deja margen (objetivo ~42) y permite reservar llamadas antes de empezar una película.

export const SUBREQUEST_LIMIT = 50
export const SUBREQUEST_TARGET = 42
/** Espera máxima que aceptamos de un Retry-After para reintentar. Más larga: cortamos la pasada. */
export const MAX_RETRY_WAIT_MS = 5_000
/** Espera si un 429/5xx no trae Retry-After. */
export const DEFAULT_RETRY_WAIT_MS = 1_000

/** Ya no queda presupuesto para la llamada: hay que cortar la pasada limpiamente. */
export class BudgetExhaustedError extends Error {
  constructor(message = 'Sin presupuesto de subrequests en esta invocación.') {
    super(message)
    this.name = 'BudgetExhaustedError'
  }
}

/** El servicio pidió parar (429/5xx tras el único reintento o con una espera demasiado larga). */
export class RateLimitedError extends Error {
  readonly status: number
  constructor(message: string, status: number) {
    super(message)
    this.name = 'RateLimitedError'
    this.status = status
  }
}

/** Quien paga una llamada: el presupuesto entero o una reserva hecha sobre él. */
export interface Meter {
  spend(): void
}

export class Budget implements Meter {
  readonly limit: number
  readonly target: number
  private usedCount = 0
  private heldCount = 0

  constructor(options: { limit?: number; target?: number } = {}) {
    this.limit = options.limit ?? SUBREQUEST_LIMIT
    this.target = Math.min(options.target ?? SUBREQUEST_TARGET, this.limit)
  }

  /** Llamadas ya hechas. */
  get used(): number {
    return this.usedCount
  }

  /** Llamadas libres hasta el objetivo, sin contar lo reservado. */
  get free(): number {
    return Math.max(0, this.target - this.usedCount - this.heldCount)
  }

  /** Gasta una llamada del margen libre (hasta el objetivo). */
  spend(): void {
    if (this.free <= 0) throw new BudgetExhaustedError()
    this.usedCount += 1
  }

  /** Gasta una llamada aunque se pase del objetivo, pero nunca del límite duro. Solo para escrituras ya comprometidas. */
  spendHard(): void {
    if (this.usedCount + this.heldCount >= this.limit) throw new BudgetExhaustedError()
    this.usedCount += 1
  }

  /** Aparta `count` llamadas si caben dentro del objetivo. null si no caben: entonces no se empieza. */
  reserve(count: number, options: { hard?: boolean } = {}): Reservation | null {
    if (count < 0 || count > this.free) return null
    this.heldCount += count
    return new Reservation(this, count, options.hard ?? false)
  }

  /** @internal */
  consumeHeld(): void {
    this.heldCount -= 1
    this.usedCount += 1
  }

  /** @internal */
  releaseHeld(count: number): void {
    this.heldCount = Math.max(0, this.heldCount - count)
  }
}

/**
 * Llamadas apartadas para una película o para las escrituras finales.
 * Si se agota, sigue tirando del margen libre; una reserva `hard` puede llegar al límite duro.
 */
export class Reservation implements Meter {
  private readonly budget: Budget
  private readonly hard: boolean
  private left: number
  private closed = false

  constructor(budget: Budget, count: number, hard: boolean) {
    this.budget = budget
    this.hard = hard
    this.left = count
  }

  spend(): void {
    if (!this.closed && this.left > 0) {
      this.left -= 1
      this.budget.consumeHeld()
      return
    }
    if (this.hard) this.budget.spendHard()
    else this.budget.spend()
  }

  /** Devuelve al presupuesto lo que no se gastó. */
  release(): void {
    if (this.closed) return
    this.closed = true
    this.budget.releaseHeld(this.left)
    this.left = 0
  }
}

export type CountedFetchOptions = {
  /** Reintentar una vez ante 429/5xx si la espera es corta. Por defecto sí. */
  retry?: boolean
  /** Para los tests. */
  sleep?: (ms: number) => Promise<void>
  fetcher?: typeof fetch
}

/**
 * fetch que cuenta cada petición (también el reintento) contra `meter`.
 * Ante 429/5xx respeta Retry-After: como mucho 1 reintento y solo si la espera es ≤ 5 s.
 * Si vuelve a fallar, lanza RateLimitedError. Sin meter, no cuenta (llamadas fuera de un presupuesto).
 */
export async function countedFetch(
  meter: Meter | undefined,
  input: string | URL,
  init?: RequestInit,
  options: CountedFetchOptions = {},
): Promise<Response> {
  const doFetch = options.fetcher ?? fetch
  const sleep = options.sleep ?? delay
  meter?.spend()
  const first = await doFetch(input, init)
  if (!isRetryable(first.status)) return first
  const wait = retryWaitMs(first.headers.get('Retry-After'))
  if (options.retry === false || wait == null || wait > MAX_RETRY_WAIT_MS) {
    throw new RateLimitedError(`${hostOf(input)} respondió ${first.status}`, first.status)
  }
  await first.body?.cancel().catch(() => undefined)
  await sleep(wait)
  meter?.spend()
  const second = await doFetch(input, init)
  if (isRetryable(second.status)) {
    throw new RateLimitedError(`${hostOf(input)} respondió ${second.status} tras reintentar`, second.status)
  }
  return second
}

export function isRetryable(status: number): boolean {
  return status === 429 || status >= 500
}

/** Milisegundos a esperar según Retry-After (segundos o fecha HTTP). null si no se entiende. */
export function retryWaitMs(header: string | null, now = Date.now()): number | null {
  if (header == null || header.trim() === '') return DEFAULT_RETRY_WAIT_MS
  const seconds = Number(header)
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000)
  const date = Date.parse(header)
  if (Number.isFinite(date)) return Math.max(0, date - now)
  return null
}

function hostOf(input: string | URL): string {
  try {
    return new URL(String(input)).hostname
  } catch {
    return 'servicio'
  }
}

export function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}
