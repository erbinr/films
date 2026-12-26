// Fuegos artificiales: qué cohetes salen, dónde estallan y dónde está cada chispa en cada momento.
// Puro y sin pantalla, para poder probarlo. FilmsCore/Fireworks.swift repite estas mismas reglas.

export const FIREWORKS_MIN_GAP_MS = 5_000
export const FIREWORKS_MAX_GAP_MS = 60_000

/** Lo que sube el cohete antes de estallar, en segundos. */
export const RISE_S = 1.1

/**
 * Cómo abre: esfera de color, sauce dorado que cae despacio, anillo inclinado
 * o esfera que acaba chisporroteando.
 */
export type FireworkKind = 'peony' | 'willow' | 'ring' | 'crackle'

type Style = {
  /** Frenado del aire. */
  drag: number
  /** Velocidad a la que acaba cayendo, en «lados» de pantalla por segundo. */
  gravity: number
  /** Cuánto dura la estela de cada chispa, en segundos. */
  trail: number
  life: [number, number]
  count: number
}

export const FIREWORK_STYLES: Record<FireworkKind, Style> = {
  peony: { drag: 2.7, gravity: 0.13, trail: 0.2, life: [1.1, 1.7], count: 84 },
  willow: { drag: 2.1, gravity: 0.19, trail: 0.55, life: [2, 2.9], count: 64 },
  ring: { drag: 2.7, gravity: 0.11, trail: 0.16, life: [1.2, 1.6], count: 44 },
  crackle: { drag: 2.8, gravity: 0.12, trail: 0.14, life: [1.4, 2.1], count: 76 },
}

export const FIREWORK_COLORS = ['#f2c96b', '#e8574f', '#f4efe6', '#6fbf73', '#5fa8e0', '#b98ae8', '#f08a4b']
/** El sauce es siempre de brasa dorada. */
const WILLOW_COLOR = '#f0b75a'

export type Spark = {
  /** Velocidad de salida, en «lados» de pantalla por segundo. */
  vx: number
  vy: number
  /** Cuánto brilla, en segundos. */
  life: number
  /** Chispa del corazón: va más despacio y con el otro color. */
  heart: boolean
}

export type Firework = {
  /** Segundos desde que empieza la tanda hasta que sale el cohete. */
  launch: number
  /** Dónde estalla, como fracción del ancho y del alto. */
  x: number
  y: number
  /** Desde qué punto del borde de abajo sale, como fracción del ancho. */
  from: number
  kind: FireworkKind
  /** Fuerza del estallido, en «lados» de pantalla por segundo. */
  power: number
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

function pickKind(random: Random): FireworkKind {
  const roll = random()
  return roll < 0.42 ? 'peony' : roll < 0.64 ? 'willow' : roll < 0.8 ? 'ring' : 'crackle'
}

/** Direcciones repartidas por una esfera y vistas de frente: por eso el borde sale más denso que el centro. */
function sphere(random: Random, count: number, power: number, life: [number, number], heart: boolean): Spark[] {
  const turn = random() * Math.PI * 2
  return Array.from({ length: count }, (_, index) => {
    const height = 1 - (2 * (index + random())) / count
    const flat = Math.sqrt(Math.max(0, 1 - height * height))
    const angle = turn + index * 2.399963 + between(random, -0.12, 0.12)
    const speed = power * between(random, 0.9, 1.04)
    return { vx: Math.cos(angle) * flat * speed, vy: height * speed, life: between(random, ...life), heart }
  })
}

/** Aro de chispas inclinado en el espacio, visto como una elipse. */
function ring(random: Random, count: number, power: number, life: [number, number]): Spark[] {
  const squash = between(random, 0.3, 0.8)
  const tilt = between(random, -0.6, 0.6)
  return Array.from({ length: count }, (_, index) => {
    const angle = ((index + random() * 0.4) / count) * Math.PI * 2
    const speed = power * between(random, 0.97, 1.03)
    const [x, y] = [Math.cos(angle) * speed, Math.sin(angle) * speed * squash]
    return {
      vx: x * Math.cos(tilt) - y * Math.sin(tilt),
      vy: x * Math.sin(tilt) + y * Math.cos(tilt),
      life: between(random, ...life),
      heart: false,
    }
  })
}

function burst(random: Random, kind: FireworkKind, power: number): Spark[] {
  const { count, life } = FIREWORK_STYLES[kind]
  if (kind === 'willow') return sphere(random, count, power, life, false)
  const shell = kind === 'ring' ? ring(random, count, power, life) : sphere(random, count, power, life, false)
  return [...shell, ...sphere(random, 24, power * 0.42, [0.8, 1.2], true)]
}

/** Una tanda: de 5 a 8 cohetes seguidos, y la espera hasta que empieza. */
export function planFireworks(random: Random = Math.random): FireworkShow {
  const gapMs = Math.round(between(random, FIREWORKS_MIN_GAP_MS, FIREWORKS_MAX_GAP_MS))
  const count = 5 + Math.min(3, Math.floor(random() * 4))
  let launch = 0
  const fireworks = Array.from({ length: count }, (): Firework => {
    const kind = pickKind(random)
    const power = between(random, 0.6, 1.1)
    const x = between(random, 0.15, 0.85)
    const item = {
      launch,
      x,
      y: between(random, 0.14, 0.5),
      from: x + between(random, -0.1, 0.1),
      kind,
      power,
      color: kind === 'willow' ? WILLOW_COLOR : pick(random, FIREWORK_COLORS),
      core: pick(random, FIREWORK_COLORS),
      sparks: burst(random, kind, power),
    }
    launch += between(random, 0.35, 1.1)
    return item
  })
  const duration = Math.max(...fireworks.map((item) => item.launch + RISE_S + Math.max(...item.sparks.map((spark) => spark.life))))
  return { gapMs, duration, fireworks }
}

/** Distancia de la chispa al centro del estallido, `t` segundos después de estallar: el aire la frena y acaba cayendo. */
export function sparkOffset(spark: Pick<Spark, 'vx' | 'vy'>, t: number, kind: FireworkKind): { x: number; y: number } {
  const { drag, gravity } = FIREWORK_STYLES[kind]
  const reach = (1 - Math.exp(-drag * t)) / drag
  // La caída también choca con el aire: tiende a una velocidad constante.
  return { x: spark.vx * reach, y: spark.vy * reach + gravity * (t - reach) }
}

/** Azar fijo entre 0 y 1 para un par de números: el mismo cuadro siempre titila igual. */
export function flicker(a: number, b: number): number {
  const value = Math.sin(a * 127.1 + b * 311.7) * 43_758.5453
  return value - Math.floor(value)
}
