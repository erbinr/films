import { useEffect, useState } from 'react'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { primaryTitle } from '@/components/movie-titles'
import { todayInLisbon } from '@/lib/format'
import type { Movie } from '@/lib/types'
import { clampDay, formatWatchDay, type WatchVenue } from '@/lib/watch-log'

export function RateSheet({
  open,
  onOpenChange,
  movie,
  initial,
  alreadyWatched,
  onSave,
  onClear,
  together = null,
  venue = 'home',
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  movie: Pick<Movie, 'title' | 'original_title' | 'original_language' | 'title_es' | 'title_pt' | 'title_en' | 'poster_url'> | null
  initial: number
  alreadyWatched: boolean
  /** `watchedOn`: día del visionado (AAAA-MM-DD) si quien marca dice que la vio; null si solo actualiza. */
  onSave: (rating: number, together: string[], watchedOn: string | null) => void
  onClear?: () => void
  /** Miembros del hogar que se pueden marcar a la vez («la vimos juntos»), con el texto para la casilla. */
  together?: { ids: string[]; label: string } | null
  /** Desde Cine el visionado se apunta como ida al cine. */
  venue?: WatchVenue
}) {
  const [value, setValue] = useState(initial)
  const [withHousehold, setWithHousehold] = useState(true)
  const [today, setToday] = useState(() => todayInLisbon())
  // Primera vez (o desde Cine): por defecto cuenta como visionado de hoy. Si ya estaba vista, cambiar la nota no cuenta.
  const [seen, setSeen] = useState(venue === 'cinema' || !alreadyWatched)
  const [day, setDay] = useState(today)
  const [pickDay, setPickDay] = useState(false)
  useEffect(() => {
    if (open) {
      const now = todayInLisbon()
      setValue(clampRating(initial))
      setWithHousehold(true)
      setToday(now)
      setDay(now)
      setPickDay(false)
      setSeen(venue === 'cinema' || !alreadyWatched)
    }
  }, [open, initial, alreadyWatched, venue])

  const seenLabel = venue === 'cinema' ? 'La vi en el cine' : alreadyWatched ? 'La he vuelto a ver' : 'La vi'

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
        <div className="flex flex-col gap-1">
          <div className="flex min-h-11 items-center gap-3 text-sm text-[var(--cream)]">
            <label className="flex flex-1 items-center gap-3">
              <input
                type="checkbox"
                className="size-5 accent-[var(--accent)]"
                checked={seen}
                onChange={(event) => setSeen(event.target.checked)}
              />
              {seenLabel} {formatWatchDay(day, today)}
            </label>
            {seen && !pickDay && (
              <button type="button" className="min-h-11 px-1 text-xs text-[var(--accent)]" onClick={() => setPickDay(true)}>
                Otro día
              </button>
            )}
          </div>
          {seen && pickDay && (
            <label className="flex items-center gap-3 pl-8 text-sm text-muted-foreground">
              Día
              <input
                type="date"
                className="h-11 rounded-lg border border-border bg-card px-3 text-[var(--cream)] [color-scheme:dark]"
                value={day}
                max={today}
                onChange={(event) => setDay(clampDay(event.target.value, today))}
              />
            </label>
          )}
          {!seen && !alreadyWatched && (
            <p className="pl-8 text-xs text-muted-foreground">Queda como vista, pero no suma a tu año.</p>
          )}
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
        <Button type="button" className="h-12" onClick={() => onSave(value, together && withHousehold ? together.ids : [], seen ? day : null)}>
          Guardar nota
        </Button>
        {alreadyWatched && onClear && (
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
