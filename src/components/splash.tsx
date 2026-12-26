import { useEffect, useState } from 'react'
import { Logo } from '@/components/logo'

const KEY = 'films.splash'
const MIN_MS = 900
const MAX_MS = 1600

// Se decide una sola vez por carga de la página (y no en cada render, ni dos veces en modo estricto).
let cold: boolean | null = null

function coldStart(): boolean {
  if (cold != null) return cold
  cold = readCold()
  return cold
}

function readCold(): boolean {
  try {
    if (sessionStorage.getItem(KEY)) return false
    sessionStorage.setItem(KEY, '1')
    return true
  } catch {
    return false
  }
}

// Solo al abrir la app desde cero: los rollos giran, se enciende el haz y el nombre, y se va en cuanto
// el catálogo está listo (mínimo lo justo para la animación, máximo 1,6 s).
export function Splash({ loading, onGone }: { loading: boolean; onGone: () => void }) {
  const [show] = useState(coldStart)
  const [minDone, setMinDone] = useState(false)
  const [maxDone, setMaxDone] = useState(false)
  const [gone, setGone] = useState(!show)
  const leaving = show && (maxDone || (minDone && !loading))

  useEffect(() => {
    if (!show) return
    const min = window.setTimeout(() => setMinDone(true), MIN_MS)
    const max = window.setTimeout(() => setMaxDone(true), MAX_MS)
    return () => {
      window.clearTimeout(min)
      window.clearTimeout(max)
    }
  }, [show])

  useEffect(() => {
    if (!leaving) return
    const timer = window.setTimeout(() => setGone(true), 360)
    return () => window.clearTimeout(timer)
  }, [leaving])

  useEffect(() => {
    if (gone) onGone()
  }, [gone, onGone])

  if (gone) return null
  return (
    <div
      className={`fixed inset-0 z-[60] flex flex-col items-center justify-center overflow-hidden bg-[var(--sala)] ${leaving ? 'splash-out' : ''}`}
      role="status"
      aria-label="Abriendo Films"
    >
      <div className="splash-beam" aria-hidden="true" />
      <Logo className="relative z-10 size-28 projector-shake" spinning />
      <p className="splash-word relative z-10 mt-4 font-serif text-3xl font-semibold text-[var(--cream)]">Films</p>
    </div>
  )
}
