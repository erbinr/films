import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Dialog as DialogPrimitive } from 'radix-ui'
import { Dice5Icon, XIcon } from 'lucide-react'
import { FactsLine, ScoresLine, WatchTag } from '@/components/data-line'
import { TrailerCta } from '@/components/hoy-feature'
import { primaryTitle } from '@/components/movie-titles'
import { Poster } from '@/components/poster'
import { Button } from '@/components/ui/button'
import { Segmented } from '@/components/ui/segmented'
import { Switch } from '@/components/ui/switch'
import { usePrefs } from '@/prefs/prefs-context'
import { genreLabel } from '@/lib/genres'
import {
  drawOne,
  mergeHouseholdStatuses,
  readSorteoOptions,
  runtimeLabel,
  shuffle,
  sorteoCandidates,
  sorteoGenres,
  writeSorteoOptions,
  type SorteoOptions,
} from '@/lib/sorteo'
import type { MovieDetails, UserStatus } from '@/lib/types'
import { cn } from 'cn'

type View = 'form' | 'spin' | 'result'

const MIN = 80
const MAX = 200
const SPIN_MS = 1800

const storage = () => (typeof localStorage === 'undefined' ? null : localStorage)

// Sorteo a pantalla completa: tres decisiones y una ruleta de pósters que se detiene en una.
export function SorteoDialog({
  open,
  onOpenChange,
  movies,
  statuses,
  partnerStatuses = [],
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  movies: MovieDetails[]
  statuses: UserStatus[]
  partnerStatuses?: UserStatus[]
}) {
  const { country, household } = usePrefs()
  const [options, setOptions] = useState<SorteoOptions>(() => readSorteoOptions(storage()))
  const [view, setView] = useState<View>('form')
  const [winner, setWinner] = useState<MovieDetails | null>(null)
  const forTwo = household != null && options.forTwo
  const pooled = useMemo(() => (forTwo ? mergeHouseholdStatuses(statuses, partnerStatuses) : statuses), [forTwo, partnerStatuses, statuses])
  const genres = useMemo(() => sorteoGenres(sorteoCandidates(movies, pooled, { ...options, genres: [] }, country)), [country, movies, options, pooled])
  const candidates = useMemo(() => sorteoCandidates(movies, pooled, options, country), [country, movies, options, pooled])

  const update = (patch: Partial<SorteoOptions>) => {
    const next = { ...options, ...patch }
    setOptions(next)
    writeSorteoOptions(storage(), next)
  }

  const close = (next: boolean) => {
    onOpenChange(next)
    if (!next) {
      setView('form')
      setWinner(null)
    }
  }

  const draw = () => {
    const picked = drawOne(candidates, winner?.id ?? null)
    if (!picked) return
    setWinner(picked)
    setView(matchMedia('(prefers-reduced-motion: reduce)').matches ? 'result' : 'spin')
  }

  return (
    <DialogPrimitive.Root open={open} onOpenChange={close}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/70 data-open:animate-in data-open:fade-in-0" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className="fixed inset-0 z-50 flex flex-col overflow-y-auto bg-[var(--sala)] px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))] outline-none data-open:animate-in data-open:fade-in-0 data-open:slide-in-from-bottom-4 sm:inset-x-auto sm:top-1/2 sm:left-1/2 sm:h-[min(760px,92dvh)] sm:w-[440px] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl sm:border sm:border-[#4a3d33]"
        >
          <header className="flex items-center justify-between">
            <DialogPrimitive.Title className="font-serif text-[26px] font-semibold">
              {view === 'form' ? '¿Qué vemos?' : view === 'spin' ? 'Sorteando…' : forTwo ? 'Les tocó' : 'Te tocó'}
            </DialogPrimitive.Title>
            <DialogPrimitive.Close className="-mr-2 grid size-11 place-items-center rounded-full text-muted-foreground hover:text-foreground" aria-label="Cerrar">
              <XIcon className="size-5" />
            </DialogPrimitive.Close>
          </header>
          {view === 'form' && (
            <Form options={options} update={update} genres={genres} count={candidates.length} household={household != null} onDraw={draw} />
          )}
          {view === 'spin' && winner && <Spin candidates={candidates} winner={winner} onDone={() => setView('result')} />}
          {view === 'result' && winner && (
            <Result
              movie={winner}
              canRetry={candidates.length > 1}
              onRetry={draw}
              onEdit={() => setView('form')}
              onOpenFicha={() => close(false)}
            />
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}

function Form({
  options,
  update,
  genres,
  count,
  household,
  onDraw,
}: {
  options: SorteoOptions
  update: (patch: Partial<SorteoOptions>) => void
  genres: string[]
  count: number
  household: boolean
  onDraw: () => void
}) {
  const slider = options.maxRuntime ?? MAX
  const toggleGenre = (genre: string) =>
    update({ genres: options.genres.includes(genre) ? options.genres.filter((item) => item !== genre) : [...options.genres, genre] })
  return (
    <div className="mt-2 flex flex-1 flex-col">
      {household && (
        <>
          <p className="mt-5 mb-2 text-sm text-muted-foreground">Para quién</p>
          <Segmented
            label="Para quién"
            value={options.forTwo ? 'two' : 'me'}
            onChange={(value) => update({ forTwo: value === 'two' })}
            options={[
              { value: 'two', label: 'Los dos' },
              { value: 'me', label: 'Solo yo' },
            ]}
          />
        </>
      )}
      <p className="mt-6 mb-2 text-sm text-muted-foreground">Ganas de</p>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Géneros">
        {genres.map((genre) => {
          const on = options.genres.includes(genre)
          return (
            <button
              key={genre}
              type="button"
              aria-pressed={on}
              onClick={() => toggleGenre(genre)}
              className={cn(
                'h-9 rounded-full px-3.5 text-[13px] transition-colors',
                on ? 'bg-[var(--pantalla)] font-medium text-[var(--sala)]' : 'bg-[var(--butaca)] text-muted-foreground',
              )}
            >
              {genreLabel(genre)}
            </button>
          )
        })}
      </div>
      {options.genres.length === 0 && <p className="mt-2 text-xs text-muted-foreground">Sin elegir, vale cualquiera.</p>}
      <div className="mt-6 flex items-baseline justify-between">
        <p className="text-sm text-muted-foreground">Tiempo</p>
        <p className="text-sm tabular-nums">
          <span className="font-semibold text-[var(--cream)]">{runtimeLabel(options.maxRuntime)}</span>
        </p>
      </div>
      <input
        type="range"
        min={MIN}
        max={MAX}
        step={10}
        value={slider}
        aria-label="Duración máxima"
        aria-valuetext={runtimeLabel(options.maxRuntime)}
        onChange={(event) => {
          const value = Number(event.target.value)
          update({ maxRuntime: value >= MAX ? null : value })
        }}
        className="mt-1 h-11 w-full cursor-pointer accent-[var(--accent)]"
      />
      <div className="mt-2 flex min-h-12 items-center justify-between gap-3 border-t border-[var(--butaca)] pt-2 text-sm">
        <span>Incluir las de comprar</span>
        <Switch checked={options.includeBuy} onChange={(value) => update({ includeBuy: value })} label="Incluir las de comprar" />
      </div>
      <p className="mt-2 text-xs text-muted-foreground">Siempre fuera: lo que ya vieron, lo oculto y el terror.</p>
      <div className="mt-auto pt-6">
        <p className="mb-2 text-center text-sm text-muted-foreground" aria-live="polite">
          {count === 0 ? 'Ninguna encaja. Prueben con más géneros o más tiempo.' : count === 1 ? '1 opción' : `${count} opciones`}
        </p>
        <Button type="button" className="h-12 w-full text-base" disabled={count === 0} onClick={onDraw}>
          <Dice5Icon />
          Sortear
        </Button>
      </div>
    </div>
  )
}

// Ruleta: los pósters pasan cada vez más despacio y se detiene en la elegida.
function Spin({ candidates, winner, onDone }: { candidates: MovieDetails[]; winner: MovieDetails; onDone: () => void }) {
  const reel = useMemo(() => {
    const others = shuffle(candidates.filter((movie) => movie.id !== winner.id)).slice(0, 11)
    const base = others.length > 0 ? others : [winner]
    return [...Array.from({ length: 14 }, (_, index) => base[index % base.length]), winner]
  }, [candidates, winner])
  const [index, setIndex] = useState(0)
  const done = useRef(onDone)
  useEffect(() => {
    done.current = onDone
  })
  useEffect(() => {
    let step = 0
    let timer = 0
    const total = reel.length - 1
    const next = () => {
      step += 1
      setIndex(step)
      if (step >= total) {
        timer = window.setTimeout(() => done.current(), 450)
        return
      }
      const progress = step / total
      timer = window.setTimeout(next, 50 + Math.pow(progress, 2.4) * (SPIN_MS / 6))
    }
    timer = window.setTimeout(next, 60)
    return () => window.clearTimeout(timer)
  }, [reel])
  const at = (offset: number) => reel[Math.max(0, Math.min(reel.length - 1, index + offset))]
  return (
    <div className="flex flex-1 flex-col items-center justify-center" aria-live="polite">
      <Reel left={at(-1)} center={at(0)} right={at(1)} />
    </div>
  )
}

function Reel({ left, center, right }: { left: MovieDetails; center: MovieDetails; right: MovieDetails }) {
  return (
    <div className="flex items-center justify-center gap-3">
      <div className="w-20 shrink-0 opacity-35">
        <Frame movie={left} />
      </div>
      <div className="w-44 shrink-0 shadow-[0_24px_48px_rgba(0,0,0,0.55)] outline-2 outline-offset-4 outline-[var(--accent)] rounded-[10px]">
        <Frame movie={center} eager />
      </div>
      <div className="w-20 shrink-0 opacity-35">
        <Frame movie={right} />
      </div>
    </div>
  )
}

function Frame({ movie, eager = false }: { movie: MovieDetails; eager?: boolean }) {
  return (
    <div className="aspect-[2/3] overflow-hidden rounded-[10px] bg-card">
      <Poster src={movie.poster_url} title={primaryTitle(movie)} size="card" eager={eager} />
    </div>
  )
}

function Result({
  movie,
  canRetry,
  onRetry,
  onEdit,
  onOpenFicha,
}: {
  movie: MovieDetails
  canRetry: boolean
  onRetry: () => void
  onEdit: () => void
  onOpenFicha: () => void
}) {
  const title = primaryTitle(movie)
  return (
    <div className="flex flex-1 flex-col">
      <div className="mt-4 flex justify-center">
        <div className="w-48 rounded-[10px] shadow-[0_24px_48px_rgba(0,0,0,0.55)]">
          <Frame movie={movie} eager />
        </div>
      </div>
      <div className="mt-5 flex flex-col items-center gap-1.5 text-center">
        <h2 className="font-serif text-2xl leading-tight font-semibold text-balance">{title}</h2>
        <FactsLine movie={movie} />
        <ScoresLine movie={movie} />
        <WatchTag movie={movie} withProvider />
      </div>
      <div className="mt-auto pt-6">
        <TrailerCta url={movie.trailer_url} title={title} href={`/pelicula/${movie.id}`} className="mt-0 md:w-full" />
        <div className="mt-2 grid grid-cols-2 gap-2">
          <Button type="button" variant="secondary" className="h-11" disabled={!canRetry} onClick={onRetry}>
            Otra
          </Button>
          <Button asChild variant="secondary" className="h-11">
            <Link to={`/pelicula/${movie.id}`} viewTransition onClick={onOpenFicha}>
              Ver ficha
            </Link>
          </Button>
        </div>
        <button type="button" onClick={onEdit} className="mt-2 h-10 w-full text-sm text-muted-foreground hover:text-foreground">
          Cambiar opciones
        </button>
      </div>
    </div>
  )
}
