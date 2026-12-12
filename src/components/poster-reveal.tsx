import { useEffect, useRef, useState } from 'react'
import { BookmarkIcon, CheckIcon } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { Poster } from '@/components/poster'
import { primaryTitle } from '@/components/movie-titles'
import { useMarkActions } from '@/components/use-mark-actions'
import { formatRating } from '@/lib/format'
import type { MovieDetails } from '@/lib/types'
import { cn } from 'cn'

// Póster del lenguaje Sala. Primer toque: se oscurece y aparecen Para ver (arriba a la izquierda), Vista
// (arriba a la derecha) y «Ver ficha» abajo. Segundo toque en la imagen: abre la ficha. Tocar fuera lo cierra.
export function PosterReveal({ movie, size = 'card', eager = false }: { movie: MovieDetails; size?: 'card' | 'thumb'; eager?: boolean }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()
  const { status, toggleWatchlist, openRate, elements } = useMarkActions(movie.id)
  const title = primaryTitle(movie)
  const watched = status?.status === 'watched'
  const listed = status?.status === 'watchlist'
  const href = `/pelicula/${movie.id}`

  useEffect(() => {
    if (!open) return
    const close = (event: PointerEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [open])

  const go = () => {
    setOpen(false)
    void navigate(href, { viewTransition: true })
  }

  return (
    <>
      <div ref={ref} className="relative aspect-[2/3] overflow-hidden rounded-[10px] bg-card shadow-[0_14px_30px_rgba(0,0,0,0.4)]">
        <button
          type="button"
          className="block h-full w-full"
          aria-label={open ? `Abrir la ficha de ${title}` : `${title}: ver acciones`}
          aria-expanded={open}
          onClick={() => (open ? go() : setOpen(true))}
        >
          <Poster src={movie.poster_url} title={title} size={size} eager={eager} />
        </button>
        {!open && (watched || listed) && (
          <span className="pointer-events-none absolute top-1.5 right-1.5 inline-flex h-5 items-center gap-0.5 rounded-md bg-[var(--sala)]/85 px-1.5 text-[11px] font-semibold text-[var(--accent)]">
            {watched ? (
              <>
                <CheckIcon className="size-3" strokeWidth={2.25} />
                {status?.rating != null ? formatRating(status.rating) : null}
              </>
            ) : (
              <BookmarkIcon className="size-3" fill="currentColor" strokeWidth={2} />
            )}
          </span>
        )}
        <div
          className={cn(
            'pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(10,8,6,0.6),rgba(10,8,6,0.25)_40%,rgba(10,8,6,0.8))] transition-opacity duration-150 motion-reduce:transition-none',
            open ? 'opacity-100' : 'opacity-0',
          )}
        />
        {open && (
          <>
            <RoundAction label={listed ? 'Quitar de Para ver' : 'Guardar para ver'} on={listed} className="left-1.5" onClick={toggleWatchlist}>
              <BookmarkIcon fill={listed ? 'currentColor' : 'none'} />
            </RoundAction>
            <RoundAction label={watched ? 'Cambiar tu nota' : 'Marcar como vista'} on={watched} className="right-1.5" onClick={openRate}>
              <CheckIcon />
            </RoundAction>
            <button type="button" onClick={go} className="absolute inset-x-0 bottom-0 h-11 text-center text-xs font-semibold text-[var(--cream)]">
              Ver ficha
            </button>
          </>
        )}
      </div>
      {elements}
    </>
  )
}

function RoundAction({
  label,
  on,
  className,
  onClick,
  children,
}: {
  label: string
  on: boolean
  className: string
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        'absolute top-1.5 grid size-9 place-items-center rounded-full [&_svg]:size-[18px]',
        on ? 'bg-[var(--accent)] text-[var(--primary-foreground)]' : 'bg-[var(--sala)]/85 text-[var(--cream)]',
        className,
      )}
    >
      {children}
    </button>
  )
}
