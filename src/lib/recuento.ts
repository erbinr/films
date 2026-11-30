import type { MovieDetails, UserStatus } from '@/lib/types'

export type RecuentoPeriod = {
  year: number
  half: 'year' | 'first'
  start: string
  end: string
  label: string
}

export type Recuento = {
  period: RecuentoPeriod
  watched: Array<{ movie: MovieDetails; status: UserStatus }>
  count: number
  rated: number
  average: number | null
  top: Array<{ movie: MovieDetails; rating: number }>
}

export function recuentoPeriods(now = new Date(), timeZone = 'Europe/Lisbon'): RecuentoPeriod[] {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit' }).formatToParts(now)
  const year = Number(parts.find((part) => part.type === 'year')?.value)
  const month = Number(parts.find((part) => part.type === 'month')?.value)
  if (!year || !month) return []
  const periods: RecuentoPeriod[] = [
    { year, half: 'year', start: `${year}-01-01`, end: `${year}-12-31`, label: `El año ${year}` },
  ]
  if (month >= 7) {
    periods.unshift({
      year,
      half: 'first',
      start: `${year}-01-01`,
      end: `${year}-06-30`,
      label: `Primer semestre ${year}`,
    })
  }
  return periods
}

export function buildRecuento(
  movies: MovieDetails[],
  statuses: UserStatus[],
  period: RecuentoPeriod,
): Recuento {
  const byId = new Map(movies.map((movie) => [movie.id, movie]))
  const watched = statuses
    .filter((row) => row.status === 'watched')
    .map((status) => {
      const date = (status.watched_at ?? status.created_at).slice(0, 10)
      const movie = byId.get(status.movie_id)
      if (!movie || date < period.start || date > period.end) return null
      return { movie, status }
    })
    .filter((row): row is { movie: MovieDetails; status: UserStatus } => row != null)
    .sort((a, b) => (b.status.watched_at ?? b.status.created_at).localeCompare(a.status.watched_at ?? a.status.created_at))
  const ratings = watched.map((row) => row.status.rating).filter((value): value is number => value != null)
  const average = ratings.length ? Math.round((ratings.reduce((sum, value) => sum + value, 0) / ratings.length) * 10) / 10 : null
  const top = watched
    .filter((row) => row.status.rating != null)
    .sort((a, b) => (b.status.rating ?? 0) - (a.status.rating ?? 0))
    .slice(0, 5)
    .map((row) => ({ movie: row.movie, rating: row.status.rating as number }))
  return { period, watched, count: watched.length, rated: ratings.length, average, top }
}
