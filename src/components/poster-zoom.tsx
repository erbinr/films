import { useState } from 'react'
import { Dialog as DialogPrimitive } from 'radix-ui'
import { ZoomInIcon } from 'lucide-react'
import { Poster } from '@/components/poster'
import { posterSrc } from '@/lib/posters'

// Portada de la ficha: tocarla la amplía a pantalla completa. Aquí no hay revelado de botones (ya están en la ficha).
export function PosterZoom({ src, title }: { src: string | null; title: string }) {
  const [open, setOpen] = useState(false)
  const large = posterSrc(src, 'hero')
  return (
    <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
      <DialogPrimitive.Trigger
        disabled={!large}
        aria-label={`Ampliar la portada de ${title}`}
        className="relative block aspect-[2/3] w-full overflow-hidden rounded-[10px] bg-card shadow-[0_14px_30px_rgba(0,0,0,0.45)] disabled:cursor-default"
      >
        <Poster src={src} title={title} eager />
        {large && (
          <span className="absolute right-1.5 bottom-1.5 grid size-7 place-items-center rounded-full bg-[var(--sala)]/80 text-[var(--pantalla)]">
            <ZoomInIcon className="size-4" strokeWidth={1.75} />
          </span>
        )}
      </DialogPrimitive.Trigger>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/92 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] outline-none data-open:animate-in data-open:zoom-in-95 data-open:fade-in-0"
        >
          <DialogPrimitive.Title className="sr-only">Portada de {title}</DialogPrimitive.Title>
          {large && (
            <img
              src={large}
              alt={`Portada de ${title}`}
              className="max-h-[calc(100%-2.5rem)] max-w-full rounded-lg object-contain shadow-2xl [touch-action:pinch-zoom]"
            />
          )}
          <p className="text-xs text-[var(--acomodador)]">Toca para cerrar</p>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
