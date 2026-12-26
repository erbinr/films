import { useId } from 'react'
import { todayInLisbon } from '@/lib/format'
import { logoLook } from '@/lib/season'
import { cn } from 'cn'

// Dónde cae el cielo de fuegos (icons/fuegos.webp, dibujado sobre el ícono de la app) en las medidas del logo.
const SKY = { x: -41.9, y: -38.2, side: 186.8 }

/**
 * Filmy, el proyector de Films. En temporada lleva gorro o fuegos artificiales detrás; `calm` quita los fuegos donde
 * estorbarían. `mood` le da vida en el sorteo con IA.
 */
export function Logo({
  className = 'size-9',
  calm = false,
  spinning = false,
  mood,
}: {
  className?: string
  calm?: boolean
  spinning?: boolean
  mood?: 'idle' | 'thinking' | 'talking'
}) {
  const raw = useId().replace(/:/g, '')
  const mask = `films-logo-${raw}`
  const look = logoLook(todayInLisbon())
  const withHat = look === 'hat'
  return (
    <svg viewBox={withHat ? '0 -14 100 114' : '0 0 100 100'} className={cn('overflow-visible', className, mood && `filmy filmy-${mood}`)} aria-hidden="true">
      {look === 'fireworks' && !calm && (
        <>
          <image href="/icons/fuegos.webp" x={SKY.x} y={SKY.y} width={SKY.side} height={SKY.side} />
          {/* Por los agujeros de los rollos se ve el fondo, no los fuegos. */}
          <circle cx="34" cy="26" r="15" fill="var(--sala)" />
          <circle cx="66" cy="26" r="15" fill="var(--sala)" />
        </>
      )}
      <defs>
        <mask id={mask}>
          <rect x="0" y="-14" width="100" height="114" fill="black" />
          <circle cx="34" cy="26" r="15.5" fill="white" />
          <circle cx="66" cy="26" r="15.5" fill="white" />
          <ReelHoles cx={34} cy={26} className={spinning ? 'reel-spin' : 'reel'} />
          <ReelHoles cx={66} cy={26} className={spinning ? 'reel-spin reel-spin-slow' : 'reel'} />
          <rect x="18" y="38" width="64" height="32" rx="9" fill="white" />
          <rect x="78" y="47" width="10" height="12" rx="5" fill="white" />
          <rect x="40" y="68" width="20" height="7" fill="white" />
          <rect x="28" y="74" width="44" height="10" rx="5" fill="white" />
        </mask>
      </defs>
      <rect x="0" y="-14" width="100" height="114" fill="var(--accent)" mask={`url(#${mask})`} />
      <g className="filmy-eyes">
        <ellipse cx="40" cy="54" rx="5.2" ry="7.6" fill="var(--sala)" />
        <ellipse cx="60" cy="54" rx="5.2" ry="7.6" fill="var(--sala)" />
      </g>
      {mood && <ellipse className="filmy-mouth" cx="50" cy="64" rx="4.4" ry="3" fill="var(--sala)" />}
      {withHat && <ChristmasHat />}
    </svg>
  )
}

// Gorro de Navidad sobre el rollo izquierdo, del 1 al 25 de diciembre.
function ChristmasHat() {
  return (
    <g transform="rotate(-18 34 14)">
      <path d="M18 14 C24 -4 44 -10 56 -2 L50 6 C44 0 34 2 30 14Z" fill="#c4473c" />
      <circle cx="57" cy="-2" r="5" fill="#f4efe6" />
      <rect x="14" y="10" width="38" height="9" rx="4.5" fill="#f4efe6" />
    </g>
  )
}

function ReelHoles({ cx, cy, className }: { cx: number; cy: number; className: string }) {
  const orbit = 7.2
  const spots = [
    [cx, cy, 3.7],
    [cx + orbit, cy, 3.1],
    [cx - orbit, cy, 3.1],
    [cx, cy - orbit, 3.1],
    [cx, cy + orbit, 3.1],
  ] as const
  return (
    <g className={className} style={{ transformOrigin: `${cx}px ${cy}px` }}>
      {spots.map(([x, y, r]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r={r} fill="black" />
      ))}
    </g>
  )
}
