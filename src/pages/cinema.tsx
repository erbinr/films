import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useCatalog } from '@/catalog/catalog-context'
import { Cartelera } from '@/components/cartelera'
import { CinemaWatched } from '@/components/cinema-watched'
import { FactsLine, ScoresLine } from '@/components/data-line'
import { HoyFeature, TrailerCta } from '@/components/hoy-feature'
import { HoySwitch } from '@/components/hoy-switch'
import { MovieTitles, primaryTitle } from '@/components/movie-titles'
import { PageState } from '@/components/page-state'
import { Poster } from '@/components/poster'
import { PosterReveal } from '@/components/poster-reveal'
import { HoySkeleton } from '@/components/skeletons'
import { Button } from '@/components/ui/button'
import { dayChipLabel, lisbonTime, nextSession, roomLine, sessionDays, versionLabel, type CinemaSession } from '@/lib/cinema'
import { lisbonToday } from '@/lib/dates'
import type { Movie } from '@/lib/types'
import { usePrefs } from '@/prefs/prefs-context'
import { cn } from 'cn'

type Session = CinemaSession

type CinemaMovie = Pick<
  Movie,
  | 'title'
  | 'original_title'
  | 'original_language'
  | 'title_es'
  | 'title_pt'
  | 'title_en'
  | 'genres'
  | 'overview'
  | 'poster_url'
  | 'trailer_url'
  | 'tmdb_vote_average'
  | 'imdb_rating'
  | 'rt_score'
> & { tmdb_id?: number | null; runtime?: number | null; country_code?: string | null; country_name?: string | null }

type Film = {
  nos_id: string
  nos_title: string
  nos_original_title: string | null
  nos_url: string
  nos_poster_url: string | null
  nos_genre: string | null
  nos_synopsis: string | null
  year: number | null
  sessions: Session[]
  movie: CinemaMovie | null
}

type Programme = {
  theater: { name: string; city: string; source_url: string }
  fetched_at: string | null
  pending?: number
  stale?: boolean
  films: Film[]
}

export function CinemaPage() {
  const { country, countryName } = usePrefs()
  const [programme, setProgramme] = useState<Programme | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [params, setParams] = useSearchParams()

  useEffect(() => {
    let cancelled = false
    void fetch('/api/cinema')
      .then(async (response) => {
        const text = await response.text()
        let body: Programme & { error?: string }
        try {
          body = JSON.parse(text) as Programme & { error?: string }
        } catch {
          throw new Error('La cartelera la sirve el Worker. En local hace falta wrangler, o la web ya desplegada.')
        }
        if (!response.ok) throw new Error(body.error || 'No se pudo leer la cartelera.')
        if (!cancelled) setProgramme(body)
      })
      .catch((caught: unknown) => {
        if (!cancelled) setError(caught instanceof Error ? caught.message : 'No se pudo leer la cartelera.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  if (loading) return <CinemaSkeleton />
  if (error) return <PageState title={error} />
  if (!programme) {
    return <PageState title="Hoy no hay funciones en la cartelera." />
  }
  if (programme.films.length === 0 && (programme.pending || programme.stale)) {
    return <PageState title="Armando la cartelera de Forum Madeira…" detail="Llega por tandas. En unos minutos aparecen las funciones." />
  }
  if (programme.films.length === 0) {
    return <PageState title="Hoy no hay funciones en la cartelera." />
  }

  const today = lisbonToday()
  const now = lisbonTime()
  const films = orderFilms(programme.films, today, now)
  const current = films.find((film) => film.nos_id === params.get('p')) ?? films[0]

  return (
    <div className="w-full px-3 pt-4 pb-10 md:px-10 md:pt-8">
      <h1 className="sr-only">Cine: {programme.theater.name}</h1>
      <HoySwitch mode="cine" />
      {country !== 'PT' && (
        <p className="mt-3 rounded-xl bg-card px-4 py-3 text-sm text-muted-foreground">
          La cartelera de Cinemas NOS Forum Madeira es solo de Portugal. Tu país ahora es {countryName}.
        </p>
      )}
      <Cartelera
        label={`En cartelera en ${programme.theater.name}`}
        items={films.map((film) => ({
          id: film.nos_id,
          title: primaryTitle(film.movie ?? fallbackTitles(film)),
          poster: film.movie?.poster_url || film.nos_poster_url,
          badge: badgeFor(nextSession(film.sessions, today, now), today),
        }))}
        selected={current?.nos_id ?? null}
        onSelect={(id) => setParams({ p: id }, { replace: true })}
      />
      {current && <CinemaFeature key={current.nos_id} film={current} today={today} now={now} cinemaName={programme.theater.name} />}
      <p className="mt-10 text-xs text-muted-foreground">
        {programme.theater.name}, Funchal. Horarios de{' '}
        <a href={programme.theater.source_url} className="underline" target="_blank" rel="noreferrer">
          Cinemas NOS
        </a>
        {programme.fetched_at ? `, actualizados el ${new Date(programme.fetched_at).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short', hourCycle: 'h23', timeZone: 'Europe/Lisbon' })}` : ''}.
        {programme.pending ? ` Faltan ${programme.pending} películas por completar.` : ''}
      </p>
    </div>
  )
}

function CinemaFeature({ film, today, now, cinemaName }: { film: Film; today: string; now: string; cinemaName: string }) {
  const catalog = useCatalog()
  const movie = film.movie
  const titles = movie ?? fallbackTitles(film)
  const title = primaryTitle(titles)
  // Si ya está en el catálogo, el póster se comporta igual que en Casa (Para ver, Vista, ficha).
  const known = movie?.tmdb_id ? (catalog.movies.find((item) => item.tmdb_id === movie.tmdb_id) ?? null) : null
  const poster = movie?.poster_url || film.nos_poster_url
  const synopsis = movie?.overview?.trim() || film.nos_synopsis?.trim() || ''
  const facts = {
    year: film.year ?? known?.year ?? null,
    runtime: movie?.runtime ?? known?.runtime ?? null,
    country_code: movie?.country_code ?? null,
  }
  const scores = {
    imdb_rating: movie?.imdb_rating ?? known?.imdb_rating ?? null,
    rt_score: movie?.rt_score ?? known?.rt_score ?? null,
    tmdb_vote_average: movie?.tmdb_vote_average ?? known?.tmdb_vote_average ?? null,
  }

  return (
    <div className="max-w-3xl">
      <HoyFeature
        label={title}
        poster={
          known ? (
            <PosterReveal movie={known} eager />
          ) : (
            <div className="aspect-[2/3] overflow-hidden rounded-[10px] bg-card shadow-[0_14px_30px_rgba(0,0,0,0.4)]">
              <Poster src={poster} title={title} eager />
            </div>
          )
        }
      >
        <MovieTitles movie={titles} variant="cinema" />
        <FactsLine movie={{ ...facts, ...scores, availability: [] }} />
        <ScoresLine movie={{ ...facts, ...scores, availability: [] }} />
      </HoyFeature>
      <TrailerCta url={movie?.trailer_url} title={title} href={known ? `/pelicula/${known.id}` : null} />
      {synopsis && <Synopsis text={synopsis} />}
      <Sessions film={film} today={today} now={now} />
      {movie?.tmdb_id ? (
        <div className="mt-3">
          <CinemaWatched tmdbId={movie.tmdb_id} titles={{ ...titles, poster_url: poster ?? null }} cinemaName={cinemaName} />
        </div>
      ) : null}
    </div>
  )
}

// Funciones por día: hora grande, sala y formato, y la versión (VO o doblada). Tocar una abre la compra en NOS.
function Sessions({ film, today, now }: { film: Film; today: string; now: string }) {
  const days = sessionDays(film.sessions)
  const upcoming = days.filter(([date]) => date >= today)
  const shown = upcoming.length > 0 ? upcoming : days
  const [day, setDay] = useState(shown[0]?.[0] ?? null)
  const sessions = shown.find(([date]) => date === day)?.[1] ?? []
  if (shown.length === 0) return null
  return (
    <section aria-label="Funciones" className="mt-5">
      {shown.length > 1 && (
        <div className="-mx-3 flex gap-1.5 overflow-x-auto px-3 pb-2.5 [scrollbar-width:none] md:mx-0 md:px-0 [&::-webkit-scrollbar]:hidden">
          {shown.map(([date]) => (
            <button
              key={date}
              type="button"
              aria-pressed={date === day}
              onClick={() => setDay(date)}
              className={cn(
                'h-8 shrink-0 rounded-full px-3 text-[13px] transition-colors',
                date === day ? 'bg-[var(--pantalla)] font-medium text-[var(--sala)]' : 'bg-[var(--butaca)] text-muted-foreground',
              )}
            >
              {dayChipLabel(date, today)}
            </button>
          ))}
        </div>
      )}
      {shown.length === 1 && <p className="pb-1 text-xs text-muted-foreground">{dayChipLabel(shown[0][0], today)}</p>}
      <ul>
        {sessions.map((session) => {
          const version = versionLabel(session.version)
          const past = session.date === today && session.time < now
          const room = roomLine(session)
          return (
            <li key={`${session.date}-${session.time}-${session.version}-${session.format}-${session.room}`}>
              <a
                href={film.nos_url}
                target="_blank"
                rel="noreferrer"
                aria-label={[session.time, room, version?.text, past ? 'ya empezó' : null].filter(Boolean).join(', ')}
                className={cn(
                  'grid min-h-12 grid-cols-[3.75rem_minmax(0,1fr)_auto] items-center gap-2.5 border-b border-[var(--butaca)] py-2',
                  past && 'opacity-45',
                )}
              >
                <span className="text-[17px] font-semibold tabular-nums">{session.time}</span>
                <span className="truncate text-xs text-muted-foreground">{room}</span>
                {version ? (
                  <span
                    className={cn(
                      'rounded-[5px] px-1.5 py-0.5 text-[11px] font-semibold',
                      version.original ? 'bg-[#3a2f20] text-[var(--accent)]' : 'bg-[var(--palco)] text-[var(--pantalla)]',
                    )}
                  >
                    {version.text}
                  </span>
                ) : (
                  <span />
                )}
              </a>
            </li>
          )
        })}
      </ul>
      <Button asChild variant="secondary" className="mt-3 h-11 w-full md:w-auto md:px-6">
        <a href={film.nos_url} target="_blank" rel="noreferrer">
          Comprar entradas en NOS
        </a>
      </Button>
    </section>
  )
}

function Synopsis({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false)
  return (
    <button
      type="button"
      lang="es"
      aria-expanded={expanded}
      onClick={() => setExpanded((value) => !value)}
      className={cn('mt-3 block w-full text-left text-sm leading-snug text-pretty text-[var(--pantalla)]/85', !expanded && 'line-clamp-3')}
    >
      {text}
    </button>
  )
}

// Primero lo que tiene función más pronto; lo que ya no tiene funciones va al final.
function orderFilms(films: Film[], today: string, now: string): Film[] {
  const key = (film: Film) => {
    const next = nextSession(film.sessions, today, now)
    return next ? `${next.date}${next.time}` : '9999'
  }
  return [...films].sort((a, b) => key(a).localeCompare(key(b)))
}

function badgeFor(session: Session | null, today: string): string | null {
  if (!session) return null
  return session.date === today ? session.time : dayChipLabel(session.date, today)
}

function fallbackTitles(film: Film): Pick<Movie, 'title' | 'original_title' | 'original_language' | 'title_es' | 'title_pt' | 'title_en'> {
  const original = (film.nos_original_title || film.nos_title).trim()
  const local = film.nos_title.trim()
  const same = original.localeCompare(local, 'es', { sensitivity: 'accent' }) === 0
  return {
    title: original,
    original_title: original,
    original_language: same ? null : 'en',
    title_es: null,
    title_pt: same ? null : local,
    title_en: null,
  }
}

function CinemaSkeleton() {
  return <HoySkeleton label="Mirando la cartelera de Forum Madeira" />
}
