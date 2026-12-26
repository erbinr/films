// Fuegos artificiales: qué cohetes salen, dónde estallan y dónde está cada chispa en cada momento.
// Puro y sin pantalla, para poder probarlo. FilmsCore/Fireworks.swift repite estas mismas reglas.

export const FIREWORKS_MIN_GAP_MS = 5_000
export const FIREWORKS_MAX_GAP_MS = 60_000

/** Lo que sube el cohete antes de estallar, en segundos. */
export const RISE_S = 0.9
/** Frenado del aire y caída de las chispas (en «lados» de pantalla por segundo al cuadrado). */
const DRAG = 2.6
const GRAVITY = 0.16

export const FIREWORK_COLORS = ['#f2c96b', '#e8574f', '#f4efe6', '#6fbf73', '#5fa8e0', '#b98ae8', '#f08a4b']

export type Spark = {
  /** Velocidad de salida, en «lados» de pantalla por segundo. */
  vx: number
  vy: number
  /** Cuánto brilla, en segundos. */
  life: number
}

export type Firework = {
  /** Segundos desde que empieza la tanda hasta que sale el cohete. */
  launch: number
  /** Dónde estalla, como fracción del ancho y del alto. */
  x: number
  y: number
  color: string
  /** Color del corazón del estallido. */
  core: string
  sparks: Spark[]
}

export type FireworkShow = { gapMs: number; duration: number; fireworks: Firework[] }

type Random = () => number

function between(random: Random, min: number, max: number): number {
  return min + random() * (max - min)
}

function pick<Value>(random: Random, values: Value[]): Value {
  return values[Math.min(values.length - 1, Math.floor(random() * values.length))]
}

function burst(random: Random): Spark[] {
  // Unos abren en anillo y otros llenan la esfera.
  const ring = random() < 0.35
  const power = between(random, 0.55, 0.95)
  const count = ring ? 40 : 64
  return Array.from({ length: count }, (_, index) => {
    const angle = ((index + random() * 0.6) / count) * Math.PI * 2
    const speed = power * (ring ? between(random, 0.92, 1) : Math.sqrt(between(random, 0.04, 1)))
    return { vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: between(random, 1.1, 1.9) }
  })
}

/** Una tanda: de 5 a 8 cohetes seguidos, y la espera hasta que empieza. */
export function planFireworks(random: Random = Math.random): FireworkShow {
  const gapMs = Math.round(between(random, FIREWORKS_MIN_GAP_MS, FIREWORKS_MAX_GAP_MS))
  const count = 5 + Math.min(3, Math.floor(random() * 4))
  let launch = 0
  const fireworks = Array.from({ length: count }, (): Firework => {
    const item = {
      launch,
      x: between(random, 0.15, 0.85),
      y: between(random, 0.14, 0.5),
      color: pick(random, FIREWORK_COLORS),
      core: pick(random, FIREWORK_COLORS),
      sparks: burst(random),
    }
    launch += between(random, 0.35, 0.95)
    return item
  })
  const duration = Math.max(...fireworks.map((item) => item.launch + RISE_S + Math.max(...item.sparks.map((spark) => spark.life))))
  return { gapMs, duration, fireworks }
}

/** Distancia de la chispa al centro del estallido, `t` segundos después de estallar. */
export function sparkOffset(spark: Spark, t: number): { x: number; y: number } {
  const reach = (1 - Math.exp(-DRAG * t)) / DRAG
  return { x: spark.vx * reach, y: spark.vy * reach + (GRAVITY * t * t) / 2 }
}
