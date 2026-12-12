import { useId } from 'react'
import { todayInLisbon } from '@/lib/format'
import { isHatSeason } from '@/lib/season'

export function Logo({ className = 'size-9', hat, spinning = false }: { className?: string; hat?: boolean; spinning?: boolean }) {
  const raw = useId().replace(/:/g, '')
  const mask = `films-logo-${raw}`
  const withHat = hat ?? isHatSeason(todayInLisbon())
  return (
    <svg viewBox={withHat ? '0 -14 100 114' : '0 0 100 100'} className={className} aria-hidden="true">
      <defs>
        <mask id={mask}>
          <rect x="0" y="-14" width="100" height="114" fill="black" />
          <circle cx="34" cy="26" r="15.5" fill="white" />
          <circle cx="66" cy="26" r="15.5" fill="white" />
          <ReelHoles cx={34} cy={26} spinning={spinning} />
          <ReelHoles cx={66} cy={26} spinning={spinning} />
          <rect x="18" y="38" width="64" height="32" rx="9" fill="white" />
          <rect x="78" y="47" width="10" height="12" rx="5" fill="white" />
          <rect x="40" y="68" width="20" height="7" fill="white" />
          <rect x="28" y="74" width="44" height="10" rx="5" fill="white" />
        </mask>
      </defs>
      <rect x="0" y="-14" width="100" height="114" fill="var(--accent)" mask={`url(#${mask})`} />
      <ellipse cx="40" cy="54" rx="5.2" ry="7.6" fill="var(--sala)" />
      <ellipse cx="60" cy="54" rx="5.2" ry="7.6" fill="var(--sala)" />
      {withHat && <ChristmasHat />}
    </svg>
  )
}

// Gorro de Navidad sobre el rollo izquierdo, del 1 al 31 de diciembre.
function ChristmasHat() {
  return (
    <g transform="rotate(-18 34 14)">
      <path d="M18 14 C24 -4 44 -10 56 -2 L50 6 C44 0 34 2 30 14Z" fill="#c4473c" />
      <circle cx="57" cy="-2" r="5" fill="#f4efe6" />
      <rect x="14" y="10" width="38" height="9" rx="4.5" fill="#f4efe6" />
    </g>
  )
}

function ReelHoles({ cx, cy, spinning }: { cx: number; cy: number; spinning: boolean }) {
  const orbit = 7.2
  const spots = [
    [cx, cy, 3.7],
    [cx + orbit, cy, 3.1],
    [cx - orbit, cy, 3.1],
    [cx, cy - orbit, 3.1],
    [cx, cy + orbit, 3.1],
  ] as const
  return (
    <g className={spinning ? 'reel-spin' : undefined} style={{ transformOrigin: `${cx}px ${cy}px` }}>
      {spots.map(([x, y, r]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r={r} fill="black" />
      ))}
    </g>
  )
}
