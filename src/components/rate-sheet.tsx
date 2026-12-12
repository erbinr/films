import { useEffect, useState } from 'react'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { primaryTitle } from '@/components/movie-titles'
import type { Movie } from '@/lib/types'

export function RateSheet({
  open,
  onOpenChange,
  movie,
  initial,
  alreadyWatched,
  onSave,
  onClear,
  together = null,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  movie: Pick<Movie, 'title' | 'original_title' | 'original_language' | 'title_es' | 'title_pt' | 'title_en' | 'poster_url'> | null
  initial: number
  alreadyWatched: boolean
  onSave: (rating: number, together: string[]) => void
  onClear: () => void
  /** Miembros del hogar que se pueden marcar a la vez («la vimos juntos»), con el texto para la casilla. */
  together?: { ids: string[]; label: string } | null
}) {
  const [value, setValue] = useState(initial)
  const [withHousehold, setWithHousehold] = useState(true)
  useEffect(() => {
    if (open) {
      setValue(clampRating(initial))
      setWithHousehold(true)
    }
  }, [open, initial])

  const tone = (value - 1) / 9
  const title = movie ? primaryTitle(movie) : 'Tu nota'

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="top-auto bottom-0 left-1/2 max-h-[90dvh] w-full max-w-lg -translate-x-1/2 translate-y-0 rounded-b-none sm:max-w-lg"
        style={{
          touchAction: 'none',
          background: `radial-gradient(120% 80% at 50% 0%, color-mix(in srgb, var(--accent) ${Math.round(10 + tone * 62)}%, transparent), var(--butaca) 68%)`,
        }}
      >
        <DialogHeader>
          <DialogTitle className="font-serif text-2xl">{alreadyWatched ? 'Tu nota' : '¿Qué tal?'}</DialogTitle>
          <DialogDescription>{title}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col items-center gap-4 py-2">
          {movie?.poster_url && (
            <img
              src={movie.poster_url}
              alt=""
              className="w-28 rounded-lg object-cover shadow-2xl"
              style={{
                aspectRatio: '2 / 3',
                transform: `scale(${1 + tone * 0.16})`,
                transition: 'transform 180ms ease, box-shadow 180ms ease',
                boxShadow: `0 18px ${20 + tone * 40}px color-mix(in srgb, var(--accent) ${Math.round(tone * 70)}%, transparent)`,
              }}
            />
          )}
          <p
            className="font-serif text-[var(--accent)] tabular-nums"
            style={{
              fontSize: `${2.4 + tone * 2.4}rem`,
              fontWeight: 500 + Math.round(tone * 300),
              lineHeight: 1,
              transition: 'font-size 180ms ease',
            }}
          >
            {value}
            <span className="ml-1 text-base font-normal text-muted-foreground">/10</span>
          </p>
          <label className="w-full">
            <span className="sr-only">Nota del 1 al 10</span>
            <input
              type="range"
              min={1}
              max={10}
              step={1}
              value={value}
              onChange={(event) => setValue(clampRating(Number(event.target.value)))}
              className="h-11 w-full cursor-pointer accent-[var(--accent)]"
              style={{ touchAction: 'none' }}
            />
          </label>
        </div>
        {together && together.ids.length > 0 && (
          <label className="flex min-h-11 items-center gap-3 text-sm text-[var(--cream)]">
            <input
              type="checkbox"
              className="size-5 accent-[var(--accent)]"
              checked={withHousehold}
              onChange={(event) => setWithHousehold(event.target.checked)}
            />
            {together.label}
          </label>
        )}
        <Button type="button" className="h-12" onClick={() => onSave(value, together && withHousehold ? together.ids : [])}>
          Guardar nota
        </Button>
        {alreadyWatched && (
          <Button type="button" variant="ghost" className="h-11" onClick={onClear}>
            Quitar de vistas
          </Button>
        )}
      </DialogContent>
    </Dialog>
  )
}

function clampRating(value: number): number {
  if (!Number.isFinite(value)) return 7
  return Math.min(10, Math.max(1, Math.round(value)))
}
