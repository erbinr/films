import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRightIcon, SofaIcon, TicketIcon } from 'lucide-react'
import { toast } from 'sonner'
import { useAuth } from '@/auth/auth-context'
import { useCatalog } from '@/catalog/catalog-context'
import { usePrefs } from '@/prefs/prefs-context'
import { primaryTitle } from '@/components/movie-titles'
import { Poster } from '@/components/poster'
import { Button } from '@/components/ui/button'
import { Segmented } from '@/components/ui/segmented'
import { Switch } from '@/components/ui/switch'
import { todayInLisbon } from '@/lib/format'
import { formatWatchDay, type WatchVenue } from '@/lib/watch-log'
import { chosenEntries, companionsFor, randomDayInYear, reviewCandidates, type DiaryMark, type ReviewChoice } from '@/lib/watch-review'
import type { MovieDetails } from '@/lib/types'

type Pick = 'no' | WatchVenue

// Perfil: repasar las vistas que no están en el diario y apuntar las de este año para que cuenten en el recuento.
export function WatchReview() {
  const { user } = useAuth()
  const catalog = useCatalog()
  const { household } = usePrefs()
  const today = todayInLisbon()
  const year = Number(today.slice(0, 4))
  const [diary, setDiary] = useState<DiaryMark[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [open, setOpen] = useState(false)
  const [choices, setChoices] = useState<Record<string, ReviewChoice>>({})
  const [together, setTogether] = useState(true)
  const [saving, setSaving] = useState(false)
  const { loadDiaryMarks } = catalog

  const reload = useCallback(async () => {
    try {
      setDiary(await loadDiaryMarks())
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }, [loadDiaryMarks])

  useEffect(() => {
    let active = true
    loadDiaryMarks().then(
      (marks) => {
        if (active) setDiary(marks)
      },
      () => {
        if (active) setFailed(true)
      },
    )
    return () => {
      active = false
    }
  }, [loadDiaryMarks])

  const userId = user?.id ?? ''
  const rows = useMemo(() => {
    if (!diary) return []
    return reviewCandidates(catalog.statuses, diary, userId)
      .map((row) => catalog.movieFor(row.movie_id))
      .filter((movie): movie is MovieDetails => Boolean(movie))
  }, [catalog, diary, userId])

  const others = (household?.members ?? []).filter((member) => member.userId !== userId && member.canMark)
  const otherName = others.length === 1 ? others[0].name : null
  const picked = chosenEntries(choices, year, today)

  if (!user || user.demo) return null

  if (failed) {
    return <p className="text-sm text-muted-foreground">No se pudo leer tu diario. Prueba de nuevo más tarde.</p>
  }
  if (!diary) {
    return <p className="text-sm text-muted-foreground">Buscando tus vistas…</p>
  }
  if (rows.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Todas tus vistas ya están en el diario.{' '}
        <Link to="/recuento" className="text-[var(--accent)]">
          Ver el recuento
        </Link>
      </p>
    )
  }

  function pickFor(movieId: string): Pick {
    return choices[movieId]?.venue ?? 'no'
  }

  function choose(movieId: string, next: Pick) {
    setChoices((state) => ({
      ...state,
      [movieId]: next === 'no' ? null : { venue: next, day: state[movieId]?.day ?? randomDayInYear(movieId, year, today) },
    }))
  }

  function setDay(movieId: string, day: string) {
    setChoices((state) => {
      const current = state[movieId]
      return current ? { ...state, [movieId]: { ...current, day } } : state
    })
  }

  function allAtHome() {
    setChoices(Object.fromEntries(rows.map((movie) => [movie.id, { venue: 'home' as const, day: choices[movie.id]?.day ?? randomDayInYear(movie.id, year, today) }])))
  }

  async function save() {
    if (!diary || picked.length === 0) return
    setSaving(true)
    let saved = 0
    for (const entry of picked) {
      const members = together ? companionsFor(entry.movieId, others.map((member) => member.userId), catalog.partnerStatuses, diary) : []
      try {
        await catalog.addToDiary(entry.movieId, { watchedOn: entry.day, venue: entry.venue }, members)
        saved += 1
      } catch {
        // Sigue con las demás; las que fallen se quedan en la lista para reintentar.
      }
    }
    setSaving(false)
    if (saved > 0) toast(saved === 1 ? `1 película apuntada en tu ${year}` : `${saved} películas apuntadas en tu ${year}`)
    if (saved < picked.length) toast.error(`No se pudieron apuntar ${picked.length - saved}. Inténtalo otra vez.`)
    setChoices({})
    await reload()
  }

  if (!open) {
    return (
      <div className="space-y-3">
        <p className="text-sm">
          {rows.length === 1 ? 'Hay 1 película vista' : `Hay ${rows.length} películas vistas`} que el recuento todavía no cuenta.
        </p>
        <Button type="button" className="h-11" onClick={() => setOpen(true)}>
          Repasar
        </Button>
      </div>
    )
  }

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" className="h-10" onClick={allAtHome}>
          Todas en casa
        </Button>
        <Button type="button" variant="outline" className="h-10" onClick={() => setChoices({})}>
          Ninguna
        </Button>
      </div>
      {others.length > 0 && (
        <div className="mt-2 flex min-h-12 items-center justify-between gap-3 border-b border-border/60 text-sm">
          <span>{otherName ? `Las vimos juntos: apuntarlas también para ${otherName}` : 'Las vimos juntos: apuntarlas también para el hogar'}</span>
          <Switch checked={together} onChange={setTogether} label="Apuntarlas también para el resto del hogar" />
        </div>
      )}
      <ul className="mt-1">
        {rows.map((movie) => (
          <ReviewRow
            key={movie.id}
            movie={movie}
            pick={pickFor(movie.id)}
            day={choices[movie.id]?.day ?? null}
            today={today}
            year={year}
            onPick={(next) => choose(movie.id, next)}
            onDay={(day) => setDay(movie.id, day)}
          />
        ))}
      </ul>
      <div className="sticky bottom-[calc(4.25rem+env(safe-area-inset-bottom)+0.75rem)] z-10 mt-4 md:bottom-4">
        <Button type="button" className="h-12 w-full shadow-lg" disabled={saving || picked.length === 0} onClick={() => void save()}>
          {saving
            ? 'Apuntando…'
            : picked.length === 0
              ? `Elige las que vieron en ${year}`
              : picked.length === 1
                ? `Apuntar 1 en el diario de ${year}`
                : `Apuntar ${picked.length} en el diario de ${year}`}
        </Button>
      </div>
      <Link to="/recuento" className="mt-3 inline-flex items-center gap-0.5 text-sm text-[var(--accent)]">
        Ver el recuento
        <ChevronRightIcon className="size-4" />
      </Link>
    </div>
  )
}

function ReviewRow({
  movie,
  pick,
  day,
  today,
  year,
  onPick,
  onDay,
}: {
  movie: MovieDetails
  pick: Pick
  day: string | null
  today: string
  year: number
  onPick: (next: Pick) => void
  onDay: (day: string) => void
}) {
  const title = primaryTitle(movie)
  return (
    <li className="grid grid-cols-[46px_minmax(0,1fr)] gap-3 border-b border-[var(--butaca)] py-3">
      <div className="aspect-[2/3] overflow-hidden rounded-[5px] bg-card">
        <Poster src={movie.poster_url} title={title} size="thumb" />
      </div>
      <div className="min-w-0">
        <p className="line-clamp-2 font-serif text-[15px] leading-tight font-semibold">
          {title}
          {movie.year && <span className="font-sans text-xs font-normal text-muted-foreground"> · {movie.year}</span>}
        </p>
        <Segmented
          className="mt-2"
          label={`¿Vieron ${title} en ${year}?`}
          value={pick}
          onChange={onPick}
          options={[
            { value: 'no', label: 'No' },
            { value: 'home', label: 'Casa', icon: SofaIcon },
            { value: 'cinema', label: 'Cine', icon: TicketIcon },
          ]}
        />
        {pick !== 'no' && day && (
          <p className="mt-1.5 text-xs text-muted-foreground">
            La vieron{' '}
            <label className="relative inline-block cursor-pointer text-[var(--accent)] underline underline-offset-2">
              {formatWatchDay(day, today)}
              <input
                type="date"
                aria-label={`Cambiar el día en que vieron ${title}`}
                value={day}
                min={`${year}-01-01`}
                max={today < `${year}-12-31` ? today : `${year}-12-31`}
                onChange={(event) => {
                  if (event.target.value) onDay(event.target.value)
                }}
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              />
            </label>
          </p>
        )}
      </div>
    </li>
  )
}
