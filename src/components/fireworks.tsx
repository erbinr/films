import { useEffect, useRef, useState } from 'react'
import { planFireworks, RISE_S, sparkOffset, type Firework, type FireworkShow } from '@/lib/fireworks'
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

function drawFirework(context: CanvasRenderingContext2D, item: Firework, t: number, size: { width: number; height: number }) {
  if (t < 0) return
  const unit = Math.min(size.width, size.height, 640)
  const x = item.x * size.width
  const y = item.y * size.height
  context.globalCompositeOperation = 'lighter'
  context.lineCap = 'round'

  if (t < RISE_S) {
    // Sube frenando y deja una estela.
    const height = (at: number) => size.height + (y - size.height) * (1 - (1 - at / RISE_S) ** 2)
    context.strokeStyle = '#f2c96b'
    trail(context, t, 0.16, 2, 0.9, (at) => ({ x, y: height(at) }))
    return
  }

  const age = t - RISE_S
  if (age < 0.25) {
    const glow = unit * 0.22
    const flash = context.createRadialGradient(x, y, 0, x, y, glow)
    flash.addColorStop(0, item.color)
    flash.addColorStop(1, 'transparent')
    context.globalAlpha = 0.55 * (1 - age / 0.25)
    context.fillStyle = flash
    context.fillRect(x - glow, y - glow, glow * 2, glow * 2)
  }
  item.sparks.forEach((spark, index) => {
    if (age >= spark.life) return
    const left = 1 - age / spark.life
    // Al final titilan antes de apagarse.
    const twinkle = left < 0.4 ? 0.55 + 0.45 * Math.sin(age * 40 + index * 1.7) : 1
    context.strokeStyle = index % 3 === 0 ? item.core : item.color
    trail(context, age, 0.3, 0.9 + 1.5 * left, Math.min(1, left * 1.6) * twinkle, (at) => {
      const offset = sparkOffset(spark, at)
      return { x: x + offset.x * unit, y: y + offset.y * unit }
    })
  })
}

const TRAIL_STEPS = 5

/** Estela que se afina y se apaga hacia atrás: tramos cortos desde `t` hasta `length` segundos antes. */
function trail(
  context: CanvasRenderingContext2D,
  t: number,
  length: number,
  width: number,
  alpha: number,
  at: (time: number) => { x: number; y: number },
) {
  let head = at(t)
  for (let step = 1; step <= TRAIL_STEPS; step++) {
    const tail = at(Math.max(0, t - (length * step) / TRAIL_STEPS))
    const share = 1 - (step - 1) / TRAIL_STEPS
    context.globalAlpha = alpha * share ** 2
    context.lineWidth = width * (0.35 + 0.65 * share)
    context.beginPath()
    context.moveTo(head.x, head.y)
    context.lineTo(tail.x, tail.y)
    context.stroke()
    head = tail
  }
}
