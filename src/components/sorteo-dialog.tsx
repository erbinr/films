import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Dialog as DialogPrimitive } from 'radix-ui'
import { Dice5Icon, SparklesIcon, XIcon } from 'lucide-react'
import { AiChat, type AiChatError } from '@/components/ai-chat'
import { useAuth } from '@/auth/auth-context'
import { AiRequestError, fetchAiStatus, sendAiMessage, startAiSorteo } from '@/lib/ai-client'
import { AI_PROVIDER_LABEL, isAiUser, type AiSpend, type AiStatus, type AiTurn } from '@/lib/ai-sorteo'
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
  clampCount,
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

type View = 'form' | 'spin' | 'result' | 'chat'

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
  const { user } = useAuth()
  // Solo Erbin y Vane (el Worker lo vuelve a comprobar y responde 403 al resto). En demo, nunca.
  const aiAllowed = Boolean(user && !user.demo && isAiUser(user.id))
  const [options, setOptions] = useState<SorteoOptions>(() => readSorteoOptions(storage()))
  const [view, setView] = useState<View>('form')
  const [winner, setWinner] = useState<MovieDetails | null>(null)
  const [aiStatus, setAiStatus] = useState<AiStatus | null>(null)
  const [turns, setTurns] = useState<AiTurn[]>([])
  const [sessionId, setSessionId] = useState<string | null>(null)
  const [aiLoading, setAiLoading] = useState(false)
  const [aiError, setAiError] = useState<AiChatError | null>(null)
  const [spend, setSpend] = useState<AiSpend | null>(null)
  const [lastMessage, setLastMessage] = useState<string | null>(null)
  const aiMode = aiAllowed && options.ai

  useEffect(() => {
    if (!open || !aiAllowed) return
    let active = true
    fetchAiStatus()
      .then((status) => {
        if (!active) return
        setAiStatus(status)
        setSpend(status.spend)
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [aiAllowed, open])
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
      setTurns([])
      setSessionId(null)
      setAiError(null)
    }
  }

  const draw = () => {
    const picked = drawOne(candidates, winner?.id ?? null)
    if (!picked) return
    setWinner(picked)
    setView(matchMedia('(prefers-reduced-motion: reduce)').matches ? 'result' : 'spin')
  }

  const failed = (error: unknown, retry: boolean) => {
    const known = error instanceof AiRequestError
    setAiError({
      message: known ? error.message : 'No se pudo usar el sorteo con IA.',
      fallback: known ? error.fallback || error.status >= 500 : true,
      retry: retry && (!known || ![403, 410, 422, 429].includes(error.status)),
    })
  }

  const drawAi = async () => {
    setView('chat')
    setTurns([])
    setSessionId(null)
    setAiError(null)
    setLastMessage(null)
    setAiLoading(true)
    try {
      const body = await startAiSorteo({ ...options, forTwo }, country)
      setSessionId(body.sessionId)
      setTurns([body.turn])
      setSpend(body.spend)
    } catch (error) {
      failed(error, true)
    } finally {
      setAiLoading(false)
    }
  }

  const sendAi = async (text: string, retrying = false) => {
    if (!sessionId) return
    if (!retrying) setTurns((current) => [...current, { role: 'user', text }])
    setLastMessage(text)
    setAiError(null)
    setAiLoading(true)
    try {
      const body = await sendAiMessage(sessionId, text)
      setTurns((current) => [...current, body.turn])
      setSpend(body.spend)
    } catch (error) {
      failed(error, true)
    } finally {
      setAiLoading(false)
    }
  }

  const retryAi = () => {
    if (sessionId && lastMessage) void sendAi(lastMessage, true)
    else void drawAi()
  }

  const title =
    view === 'form' ? '¿Qué vemos?' : view === 'spin' ? 'Sorteando…' : view === 'chat' ? 'Sorteo con IA' : forTwo ? 'Les tocó' : 'Te tocó'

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
              {title}
            </DialogPrimitive.Title>
            <DialogPrimitive.Close className="-mr-2 grid size-11 place-items-center rounded-full text-muted-foreground hover:text-foreground" aria-label="Cerrar">
              <XIcon className="size-5" />
            </DialogPrimitive.Close>
          </header>
          {view === 'form' && (
            <Form
              options={options}
              update={update}
              genres={genres}
              count={candidates.length}
              household={household != null}
              ai={aiAllowed ? { status: aiStatus } : null}
              onDraw={aiMode ? () => void drawAi() : draw}
            />
          )}
          {view === 'chat' && (
            <AiChat
              turns={turns}
              movies={movies}
              loading={aiLoading}
              error={aiError}
              spend={spend}
              onSend={(text) => void sendAi(text)}
              onRetry={retryAi}
              onRandom={draw}
              onEdit={() => setView('form')}
              onOpenFicha={() => close(false)}
            />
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
  ai,
  onDraw,
}: {
  options: SorteoOptions
  update: (patch: Partial<SorteoOptions>) => void
  genres: string[]
  count: number
  household: boolean
  /** Solo para Erbin y Vane: elegir entre IA y azar. */
  ai: { status: AiStatus | null } | null
  onDraw: () => void
}) {
  const slider = options.maxRuntime ?? MAX
  const aiOn = ai != null && options.ai
  const noProvider = aiOn && ai.status != null && ai.status.active == null
  const toggleGenre = (genre: string) =>
    update({ genres: options.genres.includes(genre) ? options.genres.filter((item) => item !== genre) : [...options.genres, genre] })
  return (
    <div className="mt-2 flex flex-1 flex-col">
      {ai && (
        <>
          <p className="mt-5 mb-2 text-sm text-muted-foreground">Cómo</p>
          <Segmented
            label="Cómo sortear"
            value={options.ai ? 'ai' : 'random'}
            onChange={(value) => update({ ai: value === 'ai' })}
            options={[
              { value: 'ai', label: 'Con IA', icon: SparklesIcon },
              { value: 'random', label: 'Al azar', icon: Dice5Icon },
            ]}
          />
          {aiOn && (
            <>
              <p className="mt-6 mb-2 text-sm text-muted-foreground">¿Cuántas opciones?</p>
              <Segmented
                label="¿Cuántas opciones?"
                value={String(options.count)}
                onChange={(value) => update({ count: clampCount(value) })}
                options={['1', '2', '3', '4'].map((value) => ({ value, label: value }))}
              />
            </>
          )}
          {noProvider && (
            <p className="mt-3 rounded-xl bg-[var(--butaca)] p-3 text-xs">
              No hay ningún proveedor de IA configurado.{' '}
              <button type="button" className="font-semibold text-[var(--accent)]" onClick={() => update({ ai: false })}>
                Usar el sorteo al azar
              </button>
            </p>
          )}
          {aiOn && ai.status?.active && ai.status.preferred && ai.status.active !== ai.status.preferred && (
            <p className="mt-2 text-xs text-muted-foreground">
              {AI_PROVIDER_LABEL[ai.status.preferred]} no tiene clave; se usará {AI_PROVIDER_LABEL[ai.status.active]}.
            </p>
          )}
        </>
      )}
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
        <span>Incluir alquiler y compra</span>
        <Switch checked={options.includeBuy} onChange={(value) => update({ includeBuy: value })} label="Incluir alquiler y compra" />
      </div>
      <p className="mt-2 text-xs text-muted-foreground">Siempre fuera: lo que ya vieron, lo oculto y el terror.</p>
      <div className="mt-auto pt-6">
        <p className="mb-2 text-center text-sm text-muted-foreground" aria-live="polite">
          {count === 0 ? 'Ninguna encaja. Prueben con más géneros o más tiempo.' : count === 1 ? '1 opción' : `${count} opciones`}
        </p>
        <Button type="button" className="h-12 w-full text-base" disabled={count === 0 || noProvider} onClick={onDraw}>
          {aiOn ? <SparklesIcon /> : <Dice5Icon />}
          {aiOn ? 'Sortear con IA' : 'Sortear'}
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
