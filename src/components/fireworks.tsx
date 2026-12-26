import { useEffect, useRef, useState } from 'react'
import { FIREWORK_STYLES, flicker, planFireworks, RISE_S, sparkOffset, type Firework, type FireworkShow } from '@/lib/fireworks'
import { useReducedMotion } from '@/lib/reduced-motion'

// Fin de año: de vez en cuando, una tanda de fuegos artificiales. No recibe toques ni suena.
export function Fireworks() {
  const reduced = useReducedMotion()
  const [show, setShow] = useState<FireworkShow | null>(null)

  // Sin tanda en pantalla, se programa la siguiente (entre 5 s y 1 min, como el trineo).
  useEffect(() => {
    if (reduced || show) return
    const next = planFireworks()
    const timer = window.setTimeout(() => setShow(next), next.gapMs)
    return () => window.clearTimeout(timer)
  }, [reduced, show])

  if (reduced || !show) return null
  return <FireworksCanvas show={show} onEnd={() => setShow(null)} />
}

function FireworksCanvas({ show, onEnd }: { show: FireworkShow; onEnd: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const end = useRef(onEnd)
  useEffect(() => {
    end.current = onEnd
  })

  useEffect(() => {
    const canvas = ref.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context) return
    const fit = () => {
      const ratio = Math.min(2, window.devicePixelRatio || 1)
      canvas.width = Math.round(canvas.clientWidth * ratio)
      canvas.height = Math.round(canvas.clientHeight * ratio)
      context.setTransform(ratio, 0, 0, ratio, 0, 0)
    }
    fit()
    window.addEventListener('resize', fit)
    let frame = 0
    let start: number | null = null
    const draw = (now: number) => {
      start ??= now
      const t = (now - start) / 1000
      if (t >= show.duration) {
        end.current()
        return
      }
      const size = { width: canvas.clientWidth, height: canvas.clientHeight }
      context.clearRect(0, 0, size.width, size.height)
      for (const item of show.fireworks) drawFirework(context, item, t - item.launch, size)
      frame = requestAnimationFrame(draw)
    }
    frame = requestAnimationFrame(draw)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', fit)
    }
  }, [show])

  return <canvas ref={ref} className="fireworks" aria-hidden="true" />
}

type Size = { width: number; height: number }
type Point = { x: number; y: number }
type Rgb = [number, number, number]

const EMBER: Rgb = [255, 122, 48]
const WHITE: Rgb = [255, 250, 238]
const TRAIL_STEPS = 5
/** Las chispas se pintan juntas por brillo: así un estallido son unos pocos trazos y no cientos. */
const LEVELS = 4

function rgb(hex: string): Rgb {
  const value = parseInt(hex.slice(1), 16)
  return [value >> 16, (value >> 8) & 255, value & 255]
}

function mix(from: Rgb, to: Rgb, share: number): string {
  const amount = Math.min(1, Math.max(0, share))
  return `rgb(${from.map((value, index) => Math.round(value + (to[index] - value) * amount)).join(' ')})`
}

function drawFirework(context: CanvasRenderingContext2D, item: Firework, t: number, size: Size) {
  if (t < 0) return
  context.lineCap = 'round'
  if (t < RISE_S) drawRocket(context, item, t, size)
  else drawBurst(context, item, t - RISE_S, size)
}

/** Sube frenando, algo inclinado, y va soltando brasas. */
function drawRocket(context: CanvasRenderingContext2D, item: Firework, t: number, size: Size) {
  const place = (at: number): Point => {
    const climbed = 1 - (1 - at / RISE_S) ** 2
    return {
      x: (item.from + (item.x - item.from) * climbed) * size.width + Math.sin(at * 23) * 1.2,
      y: size.height + (item.y - 1) * size.height * climbed,
    }
  }
  context.globalCompositeOperation = 'lighter'
  let head = place(t)
  for (let step = 1; step <= TRAIL_STEPS; step++) {
    const tail = place(Math.max(0, t - (0.14 * step) / TRAIL_STEPS))
    const share = 1 - (step - 1) / TRAIL_STEPS
    context.strokeStyle = mix(EMBER, WHITE, share)
    context.globalAlpha = 0.9 * share ** 2
    context.lineWidth = 2.2 * share
    context.beginPath()
    context.moveTo(head.x, head.y)
    context.lineTo(tail.x, tail.y)
    context.stroke()
    head = tail
  }
  context.fillStyle = mix(EMBER, WHITE, 0.35)
  const last = Math.floor(t / 0.02)
  for (let index = Math.max(0, last - 22); index <= last; index++) {
    const age = t - index * 0.02
    const from = place(index * 0.02)
    context.globalAlpha = 0.75 * Math.max(0, 1 - age / 0.46) * flicker(index, last)
    const drift = (flicker(index, 1) - 0.5) * 30 * age
    context.fillRect(from.x + drift - 0.7, from.y + 50 * age * age - 0.7, 1.4, 1.4)
  }
}

function drawBurst(context: CanvasRenderingContext2D, item: Firework, age: number, size: Size) {
  const unit = Math.min(size.width, size.height, 640)
  const x = item.x * size.width
  const y = item.y * size.height
  const style = FIREWORK_STYLES[item.kind]
  const life = style.life[1]
  if (age >= life) return
  const color = rgb(item.color)
  const reach = (item.power / style.drag) * unit

  // Humo oscuro detrás: también hace que se distingan sobre una portada clara.
  const smoke = 0.42 * Math.min(1, age / 0.18) * (1 - age / life)
  context.globalCompositeOperation = 'source-over'
  glow(context, x, y + age * unit * 0.03, reach * 1.25, '12 12 14', smoke)

  context.globalCompositeOperation = 'lighter'
  if (age < 0.45) glow(context, x, y, reach * 1.5, color.join(' '), 0.36 * (1 - age / 0.45) ** 2)
  if (age < 0.12) glow(context, x, y, unit * 0.09, WHITE.join(' '), 1 - age / 0.12)

  const groups = Array.from({ length: LEVELS * 2 }, (): Point[][] => [])
  const crackles: Point[] = []
  const beat = Math.floor(age * 20)
  item.sparks.forEach((spark, index) => {
    if (age >= spark.life) return
    const left = 1 - age / spark.life
    const crackling = item.kind === 'crackle' && !spark.heart && left < 0.5
    const twinkle = left < 0.4 ? 0.45 + 0.55 * flicker(index, beat) : 1
    const bright = Math.min(1, left * 1.7) * twinkle * (crackling ? 0.45 : 1)
    const points = Array.from({ length: TRAIL_STEPS + 1 }, (_, step) => {
      const offset = sparkOffset(spark, Math.max(0, age - (style.trail * step) / TRAIL_STEPS), item.kind)
      return { x: x + offset.x * unit, y: y + offset.y * unit }
    })
    groups[(spark.heart ? LEVELS : 0) + Math.min(LEVELS - 1, Math.floor(bright * LEVELS))].push(points)
    if (crackling && flicker(index, beat + 0.5) > 0.7) crackles.push(points[0])
  })

  // Nacen casi blancas, toman su color y se apagan en brasa.
  const heat = 1 - age / 0.28
  const cooling = (age / life - 0.55) * 1.4
  groups.forEach((sparks, group) => {
    if (!sparks.length) return
    const tone = group >= LEVELS ? rgb(item.core) : color
    const bright = ((group % LEVELS) + 1) / LEVELS
    const body = heat > 0 ? mix(tone, WHITE, heat) : mix(tone, EMBER, cooling)
    for (let step = 0; step < TRAIL_STEPS; step++) {
      const share = 1 - step / TRAIL_STEPS
      context.beginPath()
      for (const points of sparks) {
        context.moveTo(points[step].x, points[step].y)
        context.lineTo(points[step + 1].x, points[step + 1].y)
      }
      context.strokeStyle = body
      if (step < 2) {
        context.globalAlpha = 0.16 * bright * share
        context.lineWidth = 6
        context.stroke()
      }
      context.globalAlpha = bright * share ** 1.6
      context.lineWidth = (0.8 + 1.1 * bright) * (0.4 + 0.6 * share)
      context.stroke()
    }
    dots(context, sparks.map((points) => points[0]), 0.7 + 0.5 * bright, mix(tone, WHITE, 0.7), bright)
  })
  dots(context, crackles, 1.7, `rgb(${WHITE.join(' ')})`, 1)
  context.globalAlpha = 1
}

function dots(context: CanvasRenderingContext2D, points: Point[], radius: number, color: string, alpha: number) {
  if (!points.length) return
  context.fillStyle = color
  context.globalAlpha = alpha
  context.beginPath()
  for (const { x, y } of points) {
    context.moveTo(x + radius, y)
    context.arc(x, y, radius, 0, Math.PI * 2)
  }
  context.fill()
}

function glow(context: CanvasRenderingContext2D, x: number, y: number, radius: number, color: string, alpha: number) {
  const gradient = context.createRadialGradient(x, y, 0, x, y, radius)
  gradient.addColorStop(0, `rgb(${color} / ${alpha})`)
  gradient.addColorStop(0.45, `rgb(${color} / ${alpha * 0.45})`)
  gradient.addColorStop(1, `rgb(${color} / 0)`)
  context.globalAlpha = 1
  context.fillStyle = gradient
  context.fillRect(x - radius, y - radius, radius * 2, radius * 2)
}
