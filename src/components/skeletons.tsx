// Esqueletos con la forma de lo que va a llegar: el hero de la portada y una rejilla de pósters.
// Hoy cargando: conmutador, cartelera y la película elegida, en el mismo sitio que tendrán.
export function HoySkeleton({ label = 'Cargando Hoy' }: { label?: string }) {
  return (
    <div role="status" aria-label={label} className="px-3 pt-4 md:px-10 md:pt-8">
      <div className="skeleton h-11 w-full rounded-full md:max-w-sm" />
      <div className="mt-5 flex gap-2 overflow-hidden">
        {Array.from({ length: 5 }, (_, index) => (
          <div key={index} className="skeleton aspect-[2/3] w-[72px] shrink-0 rounded-lg md:w-20" />
        ))}
      </div>
      <div className="mt-5 grid max-w-3xl grid-cols-[minmax(0,9.5rem)_minmax(0,1fr)] gap-3.5 md:grid-cols-[13rem_minmax(0,1fr)] md:gap-6">
        <div className="skeleton aspect-[2/3] rounded-[10px]" />
        <div className="space-y-2.5 pt-1">
          <div className="skeleton h-6 w-4/5 rounded" />
          <div className="skeleton h-4 w-3/5 rounded" />
          <div className="skeleton h-4 w-2/5 rounded" />
        </div>
      </div>
      <div className="skeleton mt-4 h-12 w-full max-w-3xl rounded-xl md:w-48" />
    </div>
  )
}

export function PosterGridSkeleton({ label, count = 9 }: { label: string; count?: number }) {
  return (
    <div role="status" aria-label={label} className="px-3 py-4 md:px-10 md:py-6">
      <div className="skeleton h-10 w-48 rounded-lg" />
      <div className="mt-8 grid grid-cols-3 gap-x-2.5 gap-y-6 sm:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
        {Array.from({ length: count }, (_, index) => (
          <div key={index} className="space-y-3">
            <div className="skeleton aspect-[2/3] rounded-xl" />
            <div className="skeleton h-5 w-3/4 rounded" />
          </div>
        ))}
      </div>
    </div>
  )
}
