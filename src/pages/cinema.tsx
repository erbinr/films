import { useEffect, useState } from 'react'
import { PlayIcon } from 'lucide-react'
import { CinemaWatched } from '@/components/cinema-watched'
import { GenreChips } from '@/components/genre-chips'
import { MovieTitles, primaryTitle } from '@/components/movie-titles'
import { Poster } from '@/components/poster'
import { TrailerDialog } from '@/components/trailer-dialog'
import { Button } from '@/components/ui/button'
import { PageState } from '@/components/page-state'
import { countryLabel } from '@/lib/country'
import { usePrefs } from '@/prefs/prefs-context'
import { lisbonToday, pickShowDays, sessionDayLabel } from '@/lib/dates'
import { formatScore, visibleRatings } from '@/lib/format'
import type { Movie } from '@/lib/types'

type Session = {
  date: string
  time: string
  version: string | null
  format: string | null
  room: string | null
}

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
> & { tmdb_id?: number | null; country_code?: string | null; country_name?: string | null }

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

  useEffect(() => {
    let cancelled = false
    void fetch('/api/cinema')
      .then(async (response) => {
        const text = await response.text()
        let body: Programme & { error?: string }
        try {
          body = JSON.parse(text) as Programme & { error?: string }
        } catch {
          throw new Error('El cartel lo sirve el Worker. En local hace falta wrangler, o la web ya desplegada.')
        }
        if (!response.ok) throw new Error(body.error || 'No se pudo leer el cartel.')
        if (!cancelled) setProgramme(body)
      })
      .catch((caught: unknown) => {
        if (!cancelled) setError(caught instanceof Error ? caught.message : 'No se pudo leer el cartel.')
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
    return <PageState title="Hoy no hay sesiones en el cartel." />
  }
  if (programme.films.length === 0 && (programme.pending || programme.stale)) {
    return <PageState title="Armando el cartel de Forum Madeira…" detail="Llega por tandas. En unos minutos aparecen las sesiones." />
  }
  if (programme.films.length === 0) {
    return <PageState title="Hoy no hay sesiones en el cartel." />
  }

  const today = lisbonToday()

  return (
    <div className="w-full px-3 py-4 md:px-10 md:py-6">
      <p className="text-xs tracking-[0.2em] text-[var(--accent)] uppercase">Funchal</p>
      <h1 className="mt-2 font-serif text-4xl">Cinema</h1>
      {country !== 'PT' && (
        <p className="mt-2 rounded-xl border border-border bg-card px-4 py-3 text-sm text-muted-foreground">
          El cartel de Cinemas NOS Forum Madeira es solo de Portugal. Tu país ahora es {countryName}.
        </p>
      )}
      <p className="mt-2 max-w-xl text-muted-foreground">
        {programme.theater.name}. Sesiones de hoy y los próximos días.
        {programme.pending ? ` El cartel se está completando (${programme.pending} pendientes).` : ''}
      </p>
      <ul className="mt-5 flex w-full flex-col gap-4">
        {programme.films.map((film) => (
          <li key={film.nos_id}>
            <CinemaCard film={film} today={today} cinemaName={programme.theater.name} />
          </li>
        ))}
      </ul>
      <p className="mt-10 text-xs text-muted-foreground">
        Horarios de{' '}
        <a href={programme.theater.source_url} className="underline" target="_blank" rel="noreferrer">
          Cinemas NOS
        </a>
        {programme.fetched_at ? ` · ${new Date(programme.fetched_at).toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' })}` : ''}
      </p>
    </div>
  )
}

function CinemaCard({ film, today, cinemaName }: { film: Film; today: string; cinemaName: string }) {
  const [open, setOpen] = useState(false)
  const [moreDays, setMoreDays] = useState(false)
  const movie = film.movie
  const titles = movie ?? fallbackTitles(film)
  const poster = movie?.poster_url || film.nos_poster_url
  const genres = movie?.genres?.length ? movie.genres : splitGenres(film.nos_genre)
  const synopsis = movie?.overview?.trim() || film.nos_synopsis?.trim() || ''
  const { primary, rest } = pickShowDays(groupSessions(film.sessions), today)
  const country = countryLabel(movie?.country_code)
  const meta = [film.year, country].filter(Boolean).join(' · ')

  return (
    <article className="grid w-full grid-cols-[7rem_minmax(0,1fr)] items-start gap-x-2.5 content-start sm:gap-x-3">
      <div className="flex min-w-0 flex-col gap-1.5">
        <div className="aspect-[2/3] overflow-hidden rounded-md bg-card">
          <Poster src={poster} title={primaryTitle(titles)} />
        </div>
        <CinemaRating imdb={movie?.imdb_rating ?? null} rt={movie?.rt_score ?? null} tmdb={movie?.tmdb_vote_average ?? null} />
        {movie?.trailer_url && (
          <Button type="button" variant="outline" className="h-9 w-full px-1 text-xs" onClick={() => setOpen(true)}>
            <PlayIcon className="size-3.5 fill-current" />
            Tráiler
          </Button>
        )}
      </div>
      <div className="flex h-auto min-w-0 flex-col items-stretch justify-start gap-1.5 self-start">
        <MovieTitles movie={titles} variant="cinema" />
        {meta && (
          <p className="text-xs text-muted-foreground" title={movie?.country_name ?? undefined}>
            {meta}
          </p>
        )}
        <GenreChips genres={genres} dense />
        {synopsis && <Synopsis text={synopsis} />}
        {primary && <DayBlock date={primary[0]} sessions={primary[1]} today={today} />}
        {moreDays && rest.map(([date, sessions]) => <DayBlock key={date} date={date} sessions={sessions} today={today} />)}
        {movie?.tmdb_id ? (
          <div>
            <CinemaWatched tmdbId={movie.tmdb_id} titles={{ ...titles, poster_url: poster ?? null }} cinemaName={cinemaName} />
          </div>
        ) : null}
        <div className="flex items-center justify-between gap-3">
          {rest.length > 0 ? (
            <button type="button" className="min-h-8 text-[11px] text-[var(--accent)] sm:text-xs" onClick={() => setMoreDays((value) => !value)}>
              {moreDays ? 'Menos días' : `Ver más días (${rest.length})`}
            </button>
          ) : (
            <span />
          )}
          <a href={film.nos_url} target="_blank" rel="noreferrer" className="ml-auto inline-flex min-h-8 items-center text-[11px] text-[var(--accent)] sm:text-xs">
            Entradas en NOS
          </a>
        </div>
      </div>
      {movie?.trailer_url && (
        <TrailerDialog url={movie.trailer_url} title={primaryTitle(titles)} open={open} onOpenChange={setOpen} />
      )}
    </article>
  )
}

function CinemaRating({ imdb, rt, tmdb }: { imdb: number | null; rt: number | null; tmdb: number | null }) {
  const ratings = visibleRatings({ imdb_rating: imdb, rt_score: rt, tmdb_vote_average: tmdb })
  if (ratings.imdb == null && ratings.rt == null && ratings.tmdb == null) {
    return <p className="text-[11px] leading-tight text-muted-foreground">Sin nota aún</p>
  }
  return (
    <div className="flex flex-col gap-0.5 text-[11px] leading-tight text-[var(--cream)]">
      {ratings.imdb != null && (
        <p>
          <span className="text-[var(--gold)]">IMDb</span> {formatScore(ratings.imdb)}
        </p>
      )}
      {ratings.rt != null && (
        <p>
          <span className="text-[#f07167]">RT</span> {ratings.rt}%
        </p>
      )}
      {ratings.tmdb != null && (
        <p className="text-muted-foreground">
          TMDB {formatScore(ratings.tmdb)}
        </p>
      )}
    </div>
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
      className={
        expanded
          ? 'block h-auto min-h-0 w-full border-0 bg-transparent p-0 text-left text-justify text-xs leading-snug hyphens-auto text-[var(--cream)]/90'
          : 'line-clamp-3 block max-h-[calc(1.375*0.75rem*3)] min-h-0 w-full overflow-hidden border-0 bg-transparent p-0 text-left text-justify text-xs leading-snug hyphens-auto text-[var(--cream)]/90'
      }
    >
      {text}
    </button>
  )
}

function splitGenres(value: string | null): string[] {
  if (!value) return []
  return value
    .split(/[,/·]/)
    .map((genre) => genre.trim())
    .filter(Boolean)
}

function DayBlock({ date, sessions, today }: { date: string; sessions: Session[]; today: string }) {
  return (
    <div>
      <p className="text-[10px] tracking-wide text-muted-foreground uppercase">{sessionDayLabel(date, today)}</p>
      <ul className="mt-1 flex flex-wrap gap-1">
        {sessions.map((session) => (
          <li
            key={`${session.date}-${session.time}-${session.version}-${session.format}-${session.room}`}
            className="rounded-lg border border-white/15 px-2 py-1 text-xs tabular-nums"
          >
            {session.time}
            <span className="ml-1 text-[10px] text-muted-foreground">{[session.version, session.format].filter(Boolean).join(' ')}</span>
          </li>
        ))}
      </ul>
    </div>
  )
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

function groupSessions(sessions: Session[]): Array<[string, Session[]]> {
  const groups = new Map<string, Session[]>()
  for (const session of sessions) {
    const list = groups.get(session.date) ?? []
    list.push(session)
    groups.set(session.date, list)
  }
  return [...groups.entries()]
}


function CinemaSkeleton() {
  return (
    <div className="w-full px-3 py-4 md:px-10 md:py-6" aria-busy="true" aria-live="polite">
      <p className="text-xs tracking-[0.2em] text-[var(--accent)] uppercase">Funchal</p>
      <h1 className="mt-2 font-serif text-4xl">Cinema</h1>
      <p className="mt-2 text-muted-foreground">Mirando el cartel de Forum Madeira…</p>
      <ul className="mt-5 flex w-full flex-col gap-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <li key={index} className="h-40 animate-pulse rounded-xl bg-card" />
        ))}
      </ul>
    </div>
  )
}
