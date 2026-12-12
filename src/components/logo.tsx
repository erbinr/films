import { useId } from 'react'

export function Logo({ className = 'size-9' }: { className?: string }) {
  const raw = useId().replace(/:/g, '')
  const mask = `films-logo-${raw}`
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden="true">
      <defs>
        <mask id={mask}>
          <rect width="100" height="100" fill="black" />
          <circle cx="34" cy="26" r="15.5" fill="white" />
          <circle cx="66" cy="26" r="15.5" fill="white" />
          <ReelHoles cx={34} cy={26} />
          <ReelHoles cx={66} cy={26} />
          <rect x="18" y="38" width="64" height="32" rx="9" fill="white" />
          <rect x="78" y="47" width="10" height="12" rx="5" fill="white" />
          <rect x="40" y="68" width="20" height="7" fill="white" />
          <rect x="28" y="74" width="44" height="10" rx="5" fill="white" />
        </mask>
      </defs>
      <rect width="100" height="100" fill="var(--accent)" mask={`url(#${mask})`} />
      <ellipse cx="40" cy="54" rx="5.2" ry="7.6" fill="var(--sala)" />
      <ellipse cx="60" cy="54" rx="5.2" ry="7.6" fill="var(--sala)" />
    </svg>
  )
}

function ReelHoles({ cx, cy }: { cx: number; cy: number }) {
  const orbit = 7.2
  const spots = [
    [cx, cy, 3.7],
    [cx + orbit, cy, 3.1],
    [cx - orbit, cy, 3.1],
    [cx, cy - orbit, 3.1],
    [cx, cy + orbit, 3.1],
  ] as const
  return (
    <>
      {spots.map(([x, y, r]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r={r} fill="black" />
      ))}
    </>
  )
}
