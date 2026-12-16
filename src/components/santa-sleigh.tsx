import { useEffect, useRef, useState, useSyncExternalStore, type AnimationEvent } from 'react'
import { playHoHoHo } from '@/lib/ho-ho-ho'
import { planSleighPass, type SleighPass } from '@/lib/sleigh'

const REDUCED = '(prefers-reduced-motion: reduce)'

function subscribeReduced(onChange: () => void) {
  const query = window.matchMedia(REDUCED)
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}

function useReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReduced,
    () => window.matchMedia(REDUCED).matches,
    () => true,
  )
}

type Pass = SleighPass & { id: number }

// De vez en cuando Santa cruza la pantalla en su trineo. Al tocarlo mientras pasa, se ríe.
// Solo el trineo recibe toques: el resto de la pantalla sigue funcionando por debajo.
export function SantaSleigh() {
  const reduced = useReducedMotion()
  const [pass, setPass] = useState<Pass | null>(null)
  const [laughing, setLaughing] = useState(false)
  const laughTimer = useRef<number | undefined>(undefined)

  // Cuando no hay trineo en pantalla, se programa la siguiente pasada (entre 5 s y 1 min).
  useEffect(() => {
    if (reduced || pass) return
    const next = planSleighPass()
    const timer = window.setTimeout(() => setPass({ ...next, id: Date.now() }), next.gapMs)
    return () => window.clearTimeout(timer)
  }, [reduced, pass])

  useEffect(() => () => window.clearTimeout(laughTimer.current), [])

  if (reduced || !pass) return null

  const finish = (event: AnimationEvent<HTMLButtonElement>) => {
    if (event.target !== event.currentTarget) return
    window.clearTimeout(laughTimer.current)
    setLaughing(false)
    setPass(null)
  }

  // El globo sale siempre al tocarlo; el sonido, si el navegador lo deja.
  const laugh = () => {
    void playHoHoHo()
    setLaughing(true)
    window.clearTimeout(laughTimer.current)
    laughTimer.current = window.setTimeout(() => setLaughing(false), 1_600)
  }

  return (
    <div className="sleigh-lane" aria-hidden="true">
      <button
        key={pass.id}
        type="button"
        tabIndex={-1}
        className="sleigh"
        data-dir={pass.direction}
        style={{ top: `${pass.topPct}%`, animationDuration: `${pass.durationMs}ms` }}
        onClick={laugh}
        onAnimationEnd={finish}
      >
        {laughing && <span className="sleigh-bubble">¡Ho, ho, ho!</span>}
        <span className="sleigh-fly">
          <SleighArt />
        </span>
      </button>
    </div>
  )
}

// Pata con rodilla: el muslo gira en la cadera y la caña se dobla al recogerla.
function Leg({ x, y, phase, front }: { x: number; y: number; phase: number; front: boolean }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <g className={front ? 'deer-leg deer-leg-front' : 'deer-leg deer-leg-back'} style={{ animationDelay: `${phase}s` }}>
        <path d="M0 0 L0.6 9" stroke="#6f4526" strokeWidth="3.2" strokeLinecap="round" />
        <g transform="translate(0.6 9)">
          <g className={front ? 'deer-shin deer-shin-front' : 'deer-shin deer-shin-back'} style={{ animationDelay: `${phase}s` }}>
            <path d="M0 0 L0 9" stroke="#6f4526" strokeWidth="2.4" strokeLinecap="round" />
            <path d="M-1.4 9.2 h3" stroke="#2a1b12" strokeWidth="2.2" strokeLinecap="round" />
          </g>
        </g>
      </g>
    </g>
  )
}

// Reno galopando; `x` es el borde izquierdo y `lag` desfasa su galope respecto al otro.
function Reindeer({ x, lag }: { x: number; lag: number }) {
  return (
    <g transform={`translate(${x} 0)`}>
      {/* Patas del lado de atrás, más oscuras para dar volumen. */}
      <g opacity="0.7">
        <Leg x={13} y={52} phase={lag - 0.3} front={false} />
        <Leg x={41} y={52} phase={lag - 0.08} front />
      </g>
      <g className="deer-body" style={{ animationDelay: `${lag}s` }}>
        <path d="M6 44 q-5 -3 -4 -8 q4 2 6 4z" fill="#f4efe6" />
        <ellipse cx="27" cy="47" rx="21" ry="9" fill="#8b5a34" />
        <ellipse cx="27" cy="51" rx="14" ry="4" fill="#c99a68" opacity="0.6" />
        <path d="M40 42 q6 -6 9 -15 l7 3 q-3 9 -9 16z" fill="#8b5a34" />
        <ellipse cx="56" cy="27" rx="8.5" ry="5" fill="#8b5a34" transform="rotate(12 56 27)" />
        <circle cx="64" cy="29.5" r="2" fill="#2a1b12" />
        <circle cx="55" cy="25" r="1.1" fill="#1a120c" />
        <path d="M50 23 l-5 -4 l5 1z" fill="#6f4526" />
        <path
          d="M52 22 q-2 -8 -8 -11 M48 16 l-5 -1 M52 22 q1 -9 7 -13 M56 13 l4 -3"
          stroke="#e3cda6"
          strokeWidth="1.8"
          strokeLinecap="round"
          fill="none"
        />
        <path d="M44 41 q4 3 9 1" stroke="#c2392f" strokeWidth="2.2" fill="none" />
        <circle cx="48" cy="43" r="1.4" fill="#e0b866" />
      </g>
      <Leg x={15} y={52} phase={lag - 0.22} front={false} />
      <Leg x={43} y={52} phase={lag} front />
    </g>
  )
}

function SleighArt() {
  return (
    <svg viewBox="0 0 300 80" className="block h-auto w-full overflow-visible">
      {/* Arneses y riendas. */}
      <path d="M104 50 Q140 58 168 44 M168 44 Q200 56 236 44" stroke="#5a3a22" strokeWidth="1.6" fill="none" />
      <path d="M90 33 Q150 22 176 41 M90 33 Q190 16 244 41" stroke="#e0b866" strokeWidth="1" fill="none" />

      <Reindeer x={122} lag={0} />
      <Reindeer x={190} lag={-0.12} />

      {/* Saco de regalos. */}
      <path d="M14 34 q-4 -16 10 -20 q10 -2 14 6 q4 10 -2 16z" fill="#3f6b3a" />
      <path d="M22 14 q3 -5 8 -2" stroke="#e0b866" strokeWidth="2" fill="none" />

      {/* Santa. */}
      <path d="M50 46 q-2 -20 8 -26 q10 -4 18 2 q6 8 4 24z" fill="#c2262e" />
      <path d="M50 38 h30 v4 h-30z" fill="#1d1410" />
      <rect x="62" y="37.5" width="6" height="5" rx="1" fill="#e0b866" />
      <path d="M74 27 q10 2 16 6" stroke="#c2262e" strokeWidth="6" strokeLinecap="round" fill="none" />
      <circle cx="91" cy="33.5" r="3.2" fill="#1d1410" />
      <circle cx="67" cy="14" r="7" fill="#f2c9a5" />
      <path d="M59 16 q0 14 9 15 q9 -1 8 -15 q-3 4 -8 4 q-6 0 -9 -4z" fill="#f4efe6" />
      <path d="M64 18 q3 2 7 0" stroke="#f4efe6" strokeWidth="3" strokeLinecap="round" />
      <circle cx="70" cy="12.5" r="1" fill="#1d1410" />
      <path d="M60 9 q2 -9 10 -8 q-10 -3 -18 6z" fill="#c2262e" />
      <path d="M59 6 q4 -6 14 -2 l-2 4 q-6 -2 -12 0z" fill="#c2262e" />
      <circle cx="51" cy="8" r="2.8" fill="#f4efe6" />
      <rect x="58" y="7.5" width="17" height="4" rx="2" fill="#f4efe6" />

      {/* Trineo. */}
      <path
        d="M8 52 Q6 30 20 28 Q30 28 36 38 L42 44 L96 44 Q106 44 104 54 L100 62 Q96 67 86 67 L24 67 Q10 67 8 52z"
        fill="#a3202a"
        stroke="#e0b866"
        strokeWidth="1.6"
      />
      <path d="M24 56 q14 -6 28 0 t28 0" stroke="#e0b866" strokeWidth="1.2" fill="none" />
      <path d="M28 67 v8 M84 67 v8" stroke="#e0b866" strokeWidth="2" />
      <path d="M4 75 H100 Q114 75 113 65 Q112 60 107 61" stroke="#e0b866" strokeWidth="2.6" strokeLinecap="round" fill="none" />
    </svg>
  )
}
