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
    <section className="px-3 py-10 md:px-10">
      <h2 className="font-serif text-2xl">Si prefieren salir</h2>
      <Link to="/cinema" className="mt-3 block max-w-xl rounded-xl border border-border bg-card px-4 py-3 hover:border-[var(--accent)]">
        <p className="text-[var(--cream)]">{next.title}</p>
        <p className="mt-0.5 text-sm text-muted-foreground">
          Forum Madeira, {sessionDayLabel(next.date, lisbonToday()).toLowerCase()} a las {next.time}. Ver la cartelera
        </p>
      </Link>
    </section>
  )
}

function shift(iso: string, days: number): string {
  const [year, month, day] = iso.split('-').map(Number)
  const date = new Date(Date.UTC(year, (month ?? 1) - 1, day ?? 1, 12))
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}
