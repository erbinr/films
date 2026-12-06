import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { MovieCard } from '@/components/movie-card'
import { Poster } from '@/components/poster'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { primaryTitle } from '@/components/movie-titles'
import {
  defaultSorteoAnswers,
  mergeHouseholdStatuses,
  pickSorteo,
  type SorteoAnswers,
  type SorteoCount,
  type SorteoDuration,
  type SorteoResult,
  type SorteoWhere,
} from '@/lib/sorteo'
import type { MovieDetails, UserStatus } from '@/lib/types'

type View = 'form' | 'spin' | 'result'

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
  const [answers, setAnswers] = useState<SorteoAnswers>(defaultSorteoAnswers)
  const [view, setView] = useState<View>('form')
  const [result, setResult] = useState<SorteoResult | null>(null)
  const [spin, setSpin] = useState(0)

  function close(next: boolean) {
    onOpenChange(next)
    if (!next) {
      setView('form')
      setResult(null)
    }
  }

  function run(nextAnswers = answers) {
    const poolStatuses = nextAnswers.forTwo ? mergeHouseholdStatuses(statuses, partnerStatuses) : statuses
    const drawn = pickSorteo(movies, poolStatuses, nextAnswers)
    setResult(drawn)
    setSpin((value) => value + 1)
    setView(drawn.picks.length === 0 ? 'result' : 'spin')
  }

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className={view === 'form' ? 'sm:max-w-lg' : 'max-h-[90vh] overflow-y-auto sm:max-w-5xl'}>
        <DialogHeader>
          <DialogTitle className="pr-8 font-serif text-2xl">Sorteo de hoy</DialogTitle>
          <DialogDescription>
            {view === 'form'
              ? 'Unas preguntas rápidas y te propongo películas al azar. El terror no entra.'
              : 'Estas son las películas que han salido.'}
          </DialogDescription>
        </DialogHeader>
        {view === 'form' ? (
          <SorteoForm
            answers={answers}
            onChange={setAnswers}
            onSubmit={() => run(answers)}
          />
        ) : view === 'spin' && result ? (
          <SorteoSpin
            key={spin}
            movies={movies}
            picks={result.picks}
            onDone={() => setView('result')}
          />
        ) : (
          <SorteoOutcome
            result={result}
            onRepeat={() => run()}
            onEdit={() => setView('form')}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

function SorteoForm({
  answers,
  onChange,
  onSubmit,
}: {
  answers: SorteoAnswers
  onChange: (answers: SorteoAnswers) => void
  onSubmit: () => void
}) {
  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault()
        onSubmit()
      }}
    >
      <ChoiceRow label="¿Cuántas opciones?">
        {([1, 2, 3, 4] as const).map((count) => (
          <Choice
            key={count}
            pressed={answers.count === count}
            onClick={() => onChange({ ...answers, count: count as SorteoCount })}
          >
            {count}
          </Choice>
        ))}
      </ChoiceRow>
      <ChoiceRow label="¿Qué te apetece?">
        <Choice pressed={answers.moods.length === 0} onClick={() => onChange({ ...answers, moods: [] })}>
          Cualquiera
        </Choice>
        {([
          ['scifi', 'Ciencia ficción y aventura'],
          ['drama', 'Drama'],
          ['comedy', 'Comedia'],
          ['action', 'Acción'],
        ] as const).map(([mood, label]) => (
          <Choice
            key={mood}
            pressed={answers.moods.includes(mood)}
            onClick={() =>
              onChange({
                ...answers,
                moods: answers.moods.includes(mood)
                  ? answers.moods.filter((item) => item !== mood)
                  : [...answers.moods, mood],
              })
            }
          >
            {label}
          </Choice>
        ))}
      </ChoiceRow>
      <ChoiceRow label="Duración máxima">
        <Choice pressed={answers.duration === 'any'} onClick={() => onChange({ ...answers, duration: 'any' as SorteoDuration })}>
          Cualquiera
        </Choice>
        <Choice pressed={answers.duration === 'under2h'} onClick={() => onChange({ ...answers, duration: 'under2h' })}>
          Menos de 2 h
        </Choice>
        <Choice pressed={answers.duration === 'under2h30'} onClick={() => onChange({ ...answers, duration: 'under2h30' })}>
          Menos de 2,5 h
        </Choice>
      </ChoiceRow>
      <ChoiceRow label="¿Dónde?">
        <Choice pressed={answers.where === 'any'} onClick={() => onChange({ ...answers, where: 'any' as SorteoWhere })}>
          Cualquiera
        </Choice>
        <Choice pressed={answers.where === 'netflix'} onClick={() => onChange({ ...answers, where: 'netflix' })}>
          Netflix
        </Choice>
        <Choice pressed={answers.where === 'prime'} onClick={() => onChange({ ...answers, where: 'prime' })}>
          Prime
        </Choice>
        <Choice pressed={answers.where === 'appletv_plus'} onClick={() => onChange({ ...answers, where: 'appletv_plus' })}>
          Apple TV+
        </Choice>
        <Choice pressed={answers.where === 'appletv_store'} onClick={() => onChange({ ...answers, where: 'appletv_store' })}>
          Alquiler o compra en Apple TV
        </Choice>
      </ChoiceRow>
      <ChoiceRow label="¿Excluir las que ya has visto?" hint="Las que has marcado como no me interesa no entran nunca.">
        <Choice pressed={answers.excludeWatched} onClick={() => onChange({ ...answers, excludeWatched: true })}>
          Sí
        </Choice>
        <Choice pressed={!answers.excludeWatched} onClick={() => onChange({ ...answers, excludeWatched: false })}>
          No
        </Choice>
      </ChoiceRow>
      <ChoiceRow label="¿Para los dos?" hint="Quita lo que cualquiera de los dos ya vio u ocultó (hace falta el hogar en Perfil).">
        <Choice pressed={answers.forTwo} onClick={() => onChange({ ...answers, forTwo: true })}>
          Sí
        </Choice>
        <Choice pressed={!answers.forTwo} onClick={() => onChange({ ...answers, forTwo: false })}>
          Solo yo
        </Choice>
      </ChoiceRow>
      <Button type="submit" className="h-11">
        Sortear
      </Button>
    </form>
  )
}

function SorteoSpin({
  movies,
  picks,
  onDone,
}: {
  movies: MovieDetails[]
  picks: MovieDetails[]
  onDone: () => void
}) {
  const posters = useMemo(() => {
    const withArt = movies.filter((movie) => movie.poster_url)
    return withArt.length > 0 ? withArt : movies
  }, [movies])
  const reduced = usePrefersReducedMotion()
  const [done, setDone] = useState(() => new Set<string>())
  const onDoneRef = useRef(onDone)
  onDoneRef.current = onDone

  useEffect(() => {
    if (reduced || picks.length === 0) onDoneRef.current()
  }, [picks.length, reduced])

  useEffect(() => {
    if (reduced || picks.length === 0 || done.size < picks.length) return
    const timer = window.setTimeout(() => onDoneRef.current(), 550)
    return () => window.clearTimeout(timer)
  }, [done, picks.length, reduced])

  if (reduced) return null

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4" aria-live="polite" aria-label="Sorteando películas">
      {picks.map((pick, index) => (
        <Reel
          key={`${pick.id}-${index}`}
          pick={pick}
          posters={posters}
          delay={index * 180}
          onStop={() => setDone((current) => new Set(current).add(`${pick.id}-${index}`))}
        />
      ))}
    </div>
  )
}

function Reel({
  pick,
  posters,
  delay,
  onStop,
}: {
  pick: MovieDetails
  posters: MovieDetails[]
  delay: number
  onStop: () => void
}) {
  const [current, setCurrent] = useState(() => posters[0] ?? pick)
  const onStopRef = useRef(onStop)
  onStopRef.current = onStop

  useEffect(() => {
    const source = posters.length > 0 ? posters : [pick]
    let frame = 0
    let wait = 45
    let timer = 0
    const tick = () => {
      frame += 1
      wait = Math.min(420, wait * 1.16 + 8)
      const next = source[frame % source.length]
      if (next) setCurrent(next)
      if (wait >= 380) {
        setCurrent(pick)
        onStopRef.current()
        return
      }
      timer = window.setTimeout(tick, wait)
    }
    timer = window.setTimeout(tick, delay)
    return () => window.clearTimeout(timer)
  }, [delay, pick, posters])

  return (
    <div className="overflow-hidden rounded-xl bg-card shadow-[0_20px_50px_rgba(0,0,0,0.35)]">
      <div className="aspect-[2/3]">
        <Poster src={current.poster_url} title={primaryTitle(current)} />
      </div>
    </div>
  )
}

function SorteoOutcome({
  result,
  onRepeat,
  onEdit,
}: {
  result: SorteoResult | null
  onRepeat: () => void
  onEdit: () => void
}) {
  if (!result || result.picks.length === 0) {
    return (
      <div className="space-y-4">
        <p className="text-muted-foreground">No he encontrado ninguna película que encaje, ni relajando los filtros.</p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" onClick={onEdit}>
            Cambiar preguntas
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-5">
      {result.notes.length > 0 && (
        <ul className="space-y-1 text-sm text-muted-foreground">
          {result.notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      )}
      <div className={`grid gap-x-3 gap-y-8 ${result.picks.length === 1 ? 'sm:grid-cols-1 sm:max-w-xs' : 'grid-cols-2 lg:grid-cols-4'}`}>
        {result.picks.map((movie) => (
          <MovieCard key={movie.id} movie={movie} />
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={onRepeat}>
          Repetir
        </Button>
        <Button type="button" variant="secondary" onClick={onEdit}>
          Cambiar preguntas
        </Button>
      </div>
    </div>
  )
}

function ChoiceRow({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <fieldset className="min-w-0">
      <legend className="text-[11px] tracking-wide text-muted-foreground uppercase">{label}</legend>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
      <div className="mt-2 flex flex-wrap gap-2">{children}</div>
    </fieldset>
  )
}

function Choice({
  pressed,
  onClick,
  children,
}: {
  pressed: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={`h-10 rounded-full px-4 text-sm ${pressed ? 'bg-[var(--accent)] text-[#1a140c]' : 'bg-card text-muted-foreground ring-1 ring-border'}`}
    >
      {children}
    </button>
  )
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  )
  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const sync = () => setReduced(media.matches)
    sync()
    media.addEventListener('change', sync)
    return () => media.removeEventListener('change', sync)
  }, [])
  return reduced
}
