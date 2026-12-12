// Esqueletos con la forma de lo que va a llegar: el hero de la portada y una rejilla de pósters.
export function HeroSkeleton() {
  return (
    <div role="status" aria-label="Cargando la sala" className="flex min-h-[78dvh] flex-col justify-end gap-4 px-3 pb-8 md:px-10 md:pb-12">
      <div className="skeleton h-4 w-48 rounded" />
      <div className="skeleton h-14 w-3/4 max-w-xl rounded-lg md:h-20" />
      <div className="skeleton h-5 w-full max-w-lg rounded" />
      <div className="flex gap-2">
        <div className="skeleton h-11 w-28 rounded-lg" />
        <div className="skeleton h-11 w-24 rounded-lg" />
      </div>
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
