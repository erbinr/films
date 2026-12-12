// Recuento del año (films_wrapped). Se lee de forma defensiva: la función devuelve jsonb.
import type { MovieDetails, UserStatus } from '@/lib/types'

export type Wrapped = {
  year: number
  movies: number
  minutes: number
  cinemaVisits: number
  togetherViews: number
  genres: { genre: string; movies: number }[]
  directors: { director: string; movies: number }[]
  byMonth: { month: number; views: number }[]
  first: { movieId: string; date: string } | null
  last: { movieId: string; date: string } | null
}

const num = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : Number(value) || 0)
const str = (value: unknown) => (typeof value === 'string' ? value : '')
const list = (value: unknown) => (Array.isArray(value) ? (value as Record<string, unknown>[]).filter((item) => item && typeof item === 'object') : [])
const point = (value: unknown) => {
  if (!value || typeof value !== 'object') return null
  const row = value as Record<string, unknown>
  return str(row.movie_id) && str(row.date) ? { movieId: str(row.movie_id), date: str(row.date) } : null
}

export function parseWrapped(value: unknown, year: number): Wrapped {
  const row = value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
  return {
    year,
    movies: num(row.movies),
    minutes: num(row.minutes),
    cinemaVisits: num(row.cinema_visits),
    togetherViews: num(row.together_views),
    genres: list(row.top_genres).map((item) => ({ genre: str(item.genre), movies: num(item.movies) })).filter((item) => item.genre),
    directors: list(row.top_directors).map((item) => ({ director: str(item.director), movies: num(item.movies) })).filter((item) => item.director),
    byMonth: list(row.by_month).map((item) => ({ month: num(item.month), views: num(item.views) })).filter((item) => item.month >= 1 && item.month <= 12),
    first: point(row.first),
    last: point(row.last),
  }
}

// Modo demo (sin base): el mismo resumen calculado con los estados guardados en el navegador.
export function localWrapped(movies: MovieDetails[], statuses: UserStatus[], year: number): Wrapped {
  const byId = new Map(movies.map((movie) => [movie.id, movie]))
  const seen = statuses
    .filter((row) => row.status === 'watched')
    .map((row) => ({ movie: byId.get(row.movie_id), date: (row.watched_at ?? row.created_at).slice(0, 10) }))
    .filter((row): row is { movie: MovieDetails; date: string } => row.movie != null && row.date.startsWith(String(year)))
    .sort((a, b) => a.date.localeCompare(b.date))
  const count = <T,>(keys: T[]) => {
    const map = new Map<T, number>()
    for (const key of keys) map.set(key, (map.get(key) ?? 0) + 1)
    return [...map.entries()].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]), 'es')).slice(0, 5)
  }
  const at = (index: number) => (seen[index] ? { movieId: seen[index].movie.id, date: seen[index].date } : null)
  return {
    year,
    movies: seen.length,
    minutes: seen.reduce((sum, row) => sum + (row.movie.runtime ?? 0), 0),
    cinemaVisits: 0,
    togetherViews: 0,
    genres: count(seen.flatMap((row) => row.movie.genres)).map(([genre, n]) => ({ genre, movies: n })),
    directors: count(seen.map((row) => row.movie.director).filter((name): name is string => Boolean(name))).map(([director, n]) => ({ director, movies: n })),
    byMonth: count(seen.map((row) => Number(row.date.slice(5, 7)))).map(([month, views]) => ({ month, views })).sort((a, b) => a.month - b.month),
    first: at(0),
    last: at(seen.length - 1),
  }
}

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

export function monthName(month: number): string {
  return MONTHS[month - 1] ?? ''
}

export function busiestMonth(byMonth: Wrapped['byMonth']): number | null {
  let best: Wrapped['byMonth'][number] | null = null
  for (const item of byMonth) if (!best || item.views > best.views) best = item
  return best && best.views > 0 ? best.month : null
}

export function dayLabel(date: string): string {
  const [, month, day] = date.split('-').map(Number)
  return month && day ? `${day} de ${monthName(month)}` : date
}

// «71 horas: casi 3 días con las luces apagadas.»
export function hoursLine(minutes: number): string {
  const hours = Math.round(minutes / 60)
  if (hours < 1) return 'Menos de una hora con las luces apagadas.'
  const head = hours === 1 ? '1 hora' : `${hours} horas`
  const days = minutes / 1440
  if (days < 1) return `${head} con las luces apagadas.`
  const whole = Math.floor(days)
  const span = days - whole >= 0.75 ? `casi ${whole + 1} días` : `más de ${whole === 1 ? 'un día' : `${whole} días`}`
  return `${head}: ${span} con las luces apagadas.`
}
