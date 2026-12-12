// Copos fijos para toda la sesión (pseudoaleatorios con semilla: el render es puro y no cambian al navegar).
function seeded(seed: number) {
  let value = seed
  return () => {
    value = (value * 16807) % 2147483647
    return (value - 1) / 2147483646
  }
}

const random = seeded(20261224)
const FLAKES = Array.from({ length: 18 }, (_, index) => ({
  id: index,
  left: random() * 100,
  size: 2 + random() * 3,
  duration: 7 + random() * 8,
  delay: -random() * 14,
  opacity: 0.35 + random() * 0.45,
}))

// Copos finos que caen hasta el borde del menú inferior. No tapan nada que se pueda tocar.
export function Snowfall() {
  const flakes = FLAKES
  return (
    <div className="snowfall md:hidden" aria-hidden="true">
      {flakes.map((flake) => (
        <i
          key={flake.id}
          style={{
            left: `${flake.left}%`,
            width: flake.size,
            height: flake.size,
            opacity: flake.opacity,
            animationDuration: `${flake.duration}s`,
            animationDelay: `${flake.delay}s`,
          }}
        />
      ))}
    </div>
  )
}

// Nieve acumulada sobre el borde superior del menú inferior; crece despacio mientras la app está abierta.
export function SnowCap() {
  return (
    <div className="snow-cap" aria-hidden="true">
      <svg viewBox="0 0 330 8" preserveAspectRatio="none" className="block h-full w-full">
        <path
          d="M0 8V5c12-3 22 1 34-1s20-4 33-1 25 2 37-1 21-2 33 1 24 1 36-1 22-3 35 0 23 2 35-1 22-2 34 1 20 1 33-1V8z"
          fill="#f4efe6"
        />
      </svg>
    </div>
  )
}
