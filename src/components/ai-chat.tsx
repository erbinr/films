import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpIcon, Dice5Icon, RotateCcwIcon } from 'lucide-react'
import { AiSpendLine } from '@/components/ai-spend'
import { FactsLine, ScoresLine, WatchTag } from '@/components/data-line'
import { Logo } from '@/components/logo'
import { primaryTitle } from '@/components/movie-titles'
import { Poster } from '@/components/poster'
import { Button } from '@/components/ui/button'
import { AI_MESSAGE_MAX, AI_PROVIDER_LABEL, type AiPick, type AiSpend, type AiTurn } from '@/lib/ai-sorteo'
import { useReducedMotion } from '@/lib/reduced-motion'
import { speechSeconds, speechWords, spokenWords } from '@/lib/speech'
import type { MovieDetails } from '@/lib/types'
import { cn } from 'cn'

export type AiChatError = { message: string; fallback: boolean; retry: boolean }

const QUICK = ['Más opciones', 'Algo más corto', 'Más reciente', 'Otras parecidas']

// Chat del sorteo con IA: cada respuesta trae un texto breve y las fichas de las películas elegidas.
export function AiChat({
  turns,
  movies,
  loading,
  error,
  spend,
  onSend,
  onRetry,
  onRandom,
  onEdit,
  onOpenFicha,
}: {
  turns: AiTurn[]
  movies: MovieDetails[]
  loading: boolean
  error: AiChatError | null
  spend: AiSpend | null
  onSend: (text: string) => void
  onRetry: () => void
  onRandom: () => void
  onEdit: () => void
  onOpenFicha: () => void
}) {
  const [draft, setDraft] = useState('')
  const end = useRef<HTMLDivElement>(null)
  const byId = new Map(movies.map((movie) => [movie.id, movie]))
  const started = turns.some((turn) => turn.role === 'assistant')

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }, [turns.length, loading, error])

  const send = (text: string) => {
    const value = text.trim()
    if (!value || loading) return
    onSend(value.slice(0, AI_MESSAGE_MAX))
    setDraft('')
  }

  return (
    <div className="mt-1 flex flex-1 flex-col">
      <AiSpendLine spend={spend} className="mb-2" />
      <div className="flex flex-1 flex-col gap-4 pb-3" aria-live="polite">
        {turns.map((turn, index) =>
          turn.role === 'user' ? (
            <p key={index} className="max-w-[85%] self-end rounded-2xl rounded-br-md bg-[var(--palco)] px-3.5 py-2 text-sm text-[var(--cream)]">
              {turn.text}
            </p>
          ) : (
            <div key={index} className="flex flex-col gap-2.5">
              <FilmySays text={turn.text} />
              {turn.picks.map((pick) => {
                const movie = byId.get(pick.id)
                return movie ? <PickCard key={pick.id} movie={movie} pick={pick} onOpen={onOpenFicha} /> : null
              })}
              <p className="text-[10px] text-muted-foreground">
                {AI_PROVIDER_LABEL[turn.provider]} · {turn.model}
              </p>
            </div>
          ),
        )}
        {loading && (
          <div className="flex items-center gap-3 text-sm text-muted-foreground">
            <Logo className="size-14 shrink-0" calm mood="thinking" />
            {started ? 'Filmy está pensando…' : 'Filmy está eligiendo entre todas las candidatas…'}
          </div>
        )}
        {error && (
          <div role="alert" className="rounded-2xl border border-[var(--acomodador)] bg-[var(--butaca)] p-3.5 text-sm">
            <p>{error.message}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {error.fallback && (
                <Button type="button" className="h-10" onClick={onRandom}>
                  <Dice5Icon />
                  Sorteo al azar
                </Button>
              )}
              {error.retry && (
                <Button type="button" variant="secondary" className="h-10" onClick={onRetry}>
                  <RotateCcwIcon />
                  Reintentar
                </Button>
              )}
            </div>
          </div>
        )}
        <div ref={end} className="scroll-mb-44" />
      </div>
      <div className="sticky bottom-0 -mx-4 border-t border-[var(--butaca)] bg-[var(--sala)] px-4 pt-2.5 pb-1">
        {started && (
          <div className="-mx-4 mb-2 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none]">
            {QUICK.map((text) => (
              <button
                key={text}
                type="button"
                disabled={loading}
                onClick={() => send(text)}
                className="h-8 shrink-0 rounded-full bg-[var(--butaca)] px-3 text-[13px] text-muted-foreground hover:text-foreground disabled:opacity-50"
              >
                {text}
              </button>
            ))}
          </div>
        )}
        <form
          className="flex items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            send(draft)
          }}
        >
          <input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            maxLength={AI_MESSAGE_MAX}
            disabled={!started}
            placeholder={started ? 'Pídanle otra cosa a Filmy…' : 'Esperando la primera respuesta…'}
            aria-label="Mensaje para Filmy"
            enterKeyHint="send"
            className="h-11 min-w-0 flex-1 rounded-full border border-border bg-[var(--butaca)] px-4 text-[16px] text-[var(--cream)] placeholder:text-muted-foreground disabled:opacity-60"
          />
          <Button type="submit" size="icon" className="size-11 shrink-0 rounded-full" disabled={!started || loading || !draft.trim()} aria-label="Enviar">
            <ArrowUpIcon />
          </Button>
        </form>
        <button type="button" onClick={onEdit} className="mt-1 h-9 w-full text-sm text-muted-foreground hover:text-foreground">
          Cambiar opciones
        </button>
      </div>
    </div>
  )
}

// Filmy dice la respuesta: las palabras aparecen al ritmo de la boca. El texto está entero desde el principio para que
// nada salte y los lectores de pantalla lo lean de una vez.
function FilmySays({ text }: { text: string }) {
  const reduced = useReducedMotion()
  const words = speechWords(text)
  const [spoken, setSpoken] = useState(0)
  const talking = !reduced && spoken < words.length

  useEffect(() => {
    if (reduced) return
    const start = performance.now()
    const timer = window.setInterval(() => {
      const elapsed = (performance.now() - start) / 1000
      setSpoken(spokenWords(text, elapsed))
      if (elapsed >= speechSeconds(text)) window.clearInterval(timer)
    }, 50)
    return () => window.clearInterval(timer)
  }, [text, reduced])

  return (
    <div className="flex items-start gap-3">
      <Logo className="size-14 shrink-0" calm mood={talking ? 'talking' : 'idle'} />
      <div className="min-w-0 flex-1 pt-0.5">
        <p className="text-[13px] font-medium text-[var(--accent)]">Filmy</p>
        <p className="text-[15px] leading-snug text-pretty">
          {words.map((word, index) => (
            <span key={index} className={cn('transition-opacity duration-150', talking && index >= spoken && 'opacity-0')}>
              {word}
            </span>
          ))}
        </p>
      </div>
    </div>
  )
}

function PickCard({ movie, pick, onOpen }: { movie: MovieDetails; pick: AiPick; onOpen: () => void }) {
  const title = primaryTitle(movie)
  return (
    <Link
      to={`/pelicula/${movie.id}`}
      viewTransition
      onClick={onOpen}
      className={cn('flex gap-3 rounded-2xl border border-[#4a3d33] bg-[var(--butaca)] p-2.5 transition-colors hover:border-[var(--acomodador)]')}
    >
      <div className="aspect-[2/3] w-[72px] shrink-0 overflow-hidden rounded-lg bg-card">
        <Poster src={movie.poster_url} title={title} size="card" />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="font-serif text-[17px] leading-tight font-semibold text-balance">{title}</p>
        <FactsLine movie={movie} />
        <ScoresLine movie={movie} />
        <div>
          <WatchTag movie={movie} withProvider />
        </div>
        <p className={cn('mt-0.5 text-[13px] leading-snug text-pretty', pick.filled ? 'text-muted-foreground italic' : 'text-foreground/85')}>{pick.reason}</p>
      </div>
    </Link>
  )
}
