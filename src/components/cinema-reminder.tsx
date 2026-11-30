import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { lisbonToday, sessionDayLabel } from '@/lib/dates'
import { usePrefs } from '@/prefs/prefs-context'

type Session = { date: string; time: string }
type Film = { nos_id: string; nos_title: string; sessions: Session[]; movie?: { title?: string; title_es?: string | null } | null }

export function CinemaReminder() {
  const { country } = usePrefs()
  const [next, setNext] = useState<{ title: string; date: string; time: string } | null>(null)

  useEffect(() => {
    if (country !== 'PT') return
    let active = true
    void fetch('/api/cinema')
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { films?: Film[] } | null) => {
        if (!active || !body?.films) return
        const today = lisbonToday()
        const tomorrow = shift(today, 1)
        const options = body.films.flatMap((film) =>
          film.sessions
            .filter((session) => session.date === today || session.date === tomorrow)
            .map((session) => ({
              title: film.movie?.title_es || film.movie?.title || film.nos_title,
              date: session.date,
              time: session.time,
            })),
        )
        options.sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`))
        setNext(options[0] ?? null)
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [country])

  if (country !== 'PT' || !next) return null
  return (
    <Link
      to="/cinema"
      className="mx-3 mt-4 block rounded-xl border border-border bg-card px-4 py-3 md:mx-10"
    >
      <p className="text-xs tracking-[0.2em] text-[var(--gold)] uppercase">Forum Madeira</p>
      <p className="mt-1 text-sm text-[var(--cream)]">
        {next.title} · {sessionDayLabel(next.date, lisbonToday())} {next.time}
      </p>
    </Link>
  )
}

function shift(iso: string, days: number): string {
  const [year, month, day] = iso.split('-').map(Number)
  const date = new Date(Date.UTC(year, (month ?? 1) - 1, day ?? 1, 12))
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}
