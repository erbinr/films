// Santa en trineo: cuándo, a qué altura y en qué dirección cruza la pantalla. Puro para poder probarlo.

export const SLEIGH_MIN_GAP_MS = 5_000
export const SLEIGH_MAX_GAP_MS = 60_000

export type SleighDirection = 'ltr' | 'rtl'

export type SleighPass = {
  /** Espera desde que salió la pasada anterior (o desde que se abre la app). */
  gapMs: number
  /** Altura en % del alto visible; deja libres la franja de arriba y el menú inferior. */
  topPct: number
  direction: SleighDirection
  /** Lo que tarda en cruzar de un borde al otro. */
  durationMs: number
}

const TOP_MIN_PCT = 8
const TOP_MAX_PCT = 62
const DURATION_MIN_MS = 7_000
const DURATION_MAX_MS = 10_000

function between(random: () => number, min: number, max: number): number {
  return min + random() * (max - min)
}

export function planSleighPass(random: () => number = Math.random): SleighPass {
  return {
    gapMs: Math.round(between(random, SLEIGH_MIN_GAP_MS, SLEIGH_MAX_GAP_MS)),
    topPct: Math.round(between(random, TOP_MIN_PCT, TOP_MAX_PCT) * 10) / 10,
    direction: random() < 0.5 ? 'ltr' : 'rtl',
    durationMs: Math.round(between(random, DURATION_MIN_MS, DURATION_MAX_MS)),
  }
}
