import { useEffect, useRef } from 'react'
import { Poster } from '@/components/poster'
import { cn } from 'cn'

export type CarteleraItem = {
  id: string
  title: string
  poster: string | null
  badge?: string | null
}

// Cartelera de Hoy: pósters de 72 px deslizables; la elegida se resalta con un borde ámbar.
// Si caben todos, quedan centrados (márgenes automáticos en los extremos); si no, se deslizan.
export function Cartelera({
  label,
  items,
  selected,
  onSelect,
}: {
  label: string
  items: CarteleraItem[]
  selected: string | null
  onSelect: (id: string) => void
}) {
  const ref = useRef<HTMLDivElement>(null)

  // Si la elegida viene de la URL (al volver de la ficha), que se vea en la tira.
  useEffect(() => {
    const strip = ref.current
    const button = strip?.querySelector<HTMLElement>('[aria-selected="true"]')
    if (!strip || !button) return
    const left = button.offsetLeft - strip.offsetLeft
    if (left < strip.scrollLeft || left + button.offsetWidth > strip.scrollLeft + strip.clientWidth) {
      strip.scrollTo({ left: Math.max(0, left - 12) })
    }
  }, [selected])

  if (items.length < 2) return null
  return (
    <div
      ref={ref}
      role="tablist"
      aria-label={label}
      className="-mx-3 mt-4 flex snap-x scroll-px-3 gap-2 overflow-x-auto px-3 pt-1 pb-2 [scrollbar-width:none] md:mx-0 md:px-0 [&::-webkit-scrollbar]:hidden [&>:first-child]:ml-auto [&>:last-child]:mr-auto"
    >
      {items.map((item) => {
        const on = item.id === selected
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={on}
            aria-label={item.badge ? `${item.title}, ${item.badge}` : item.title}
            onClick={() => onSelect(item.id)}
            className={cn(
              'relative w-[72px] shrink-0 snap-start overflow-hidden rounded-lg transition-opacity motion-reduce:transition-none md:w-20',
              on ? 'opacity-100 outline-2 outline-offset-2 outline-[var(--accent)]' : 'opacity-50 hover:opacity-80',
            )}
          >
            <div className="aspect-[2/3] bg-card">
              <Poster src={item.poster} title={item.title} size="thumb" eager />
            </div>
            {item.badge && (
              <span className="absolute bottom-1 left-1 rounded bg-[var(--sala)]/85 px-1 text-[10px] font-semibold text-[var(--pantalla)] tabular-nums">
                {item.badge}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}
