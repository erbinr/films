// Recuento del año (films_wrapped). Se lee de forma defensiva: la función devuelve jsonb.
import type { MovieDetails, UserStatus } from '@/lib/types'

export type WrappedGenre = { genre: string; movies: number; avgRating: number | null }
export type WrappedDirector = { director: string; movies: number; avgRating: number | null }
export type WrappedRated = { movieId: string; rating: number }

export type Wrapped = {
  year: number
  movies: number
  homeMovies: number
  cinemaMovies: number
  minutes: number
  cinemaVisits: number
  togetherViews: number
  genres: WrappedGenre[]
  directors: WrappedDirector[]
  topRated: WrappedRated[]
  byMonth: { month: number; views: number }[]
  first: { movieId: string; date: string } | null
  last: { movieId: string; date: string } | null
}

const num = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : Number(value) || 0)
const optNum = (value: unknown): number | null => {
  if (value == null || value === '') return null
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(parsed) ? parsed : null
}
const str = (value: unknown) => (typeof value === 'string' ? value : '')
const list = (value: unknown) => (Array.isArray(value) ? (value as Record<string, unknown>[]).filter((item) => item && typeof item === 'object') : [])
const point = (value: unknown) => {
  if (!value || typeof value !== 'object') return null
  const row = value as Record<string, unknown>
  return str(row.movie_id) && str(row.date) ? { movieId: str(row.movie_id), date: str(row.date) } : null
}

/** Puntaje compuesto que cruza cantidad vista con puntuación, priorizando puntuación. */
export function favoriteScore(movies: number, avgRating: number | null): number {
  if (avgRating == null || movies <= 0) return -1
  return avgRating + Math.log2(movies) * 0.45
}

export function sortFavorites<T extends { movies: number; avgRating: number | null }>(rows: T[], labelOf: (row: T) => string): T[] {
  return [...rows].sort((a, b) => {
    const scoreDiff = favoriteScore(b.movies, b.avgRating) - favoriteScore(a.movies, a.avgRating)
    if (Math.abs(scoreDiff) > 1e-9) return scoreDiff
    if (b.movies !== a.movies) return b.movies - a.movies
    return labelOf(a).localeCompare(labelOf(b), 'es')
  })
}

export function parseWrapped(value: unknown, year: number): Wrapped {
  const row = value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
  const movies = num(row.movies)
  const cinemaMovies = num(row.cinema_movies)
  const homeMovies = row.home_movies != null ? num(row.home_movies) : Math.max(0, movies - cinemaMovies)
  const genres = list(row.top_genres)
    .map((item) => ({ genre: str(item.genre), movies: num(item.movies), avgRating: optNum(item.avg_rating) }))
    .filter((item) => item.genre)
  const directors = list(row.top_directors)
    .map((item) => ({ director: str(item.director), movies: num(item.movies), avgRating: optNum(item.avg_rating) }))
    .filter((item) => item.director)
  const topRated = list(row.top_rated)
    .map((item) => ({ movieId: str(item.movie_id), rating: num(item.rating) }))
    .filter((item) => item.movieId && item.rating > 0)
    .sort((a, b) => b.rating - a.rating)
  return {
    year,
    movies,
    homeMovies,
    cinemaMovies,
    minutes: num(row.minutes),
    cinemaVisits: num(row.cinema_visits),
    togetherViews: num(row.together_views),
    genres: sortFavorites(genres, (item) => item.genre),
    directors: sortFavorites(directors, (item) => item.director),
    topRated,
    byMonth: list(row.by_month)
      .map((item) => ({ month: num(item.month), views: num(item.views) }))
      .filter((item) => item.month >= 1 && item.month <= 12),
    first: point(row.first),
    last: point(row.last),
  }
}

// Completa promedios de nota y favoritos en el cliente si el RPC aún no trae avg_rating.
export function enrichWrappedRatings(wrapped: Wrapped, movies: MovieDetails[], statuses: UserStatus[]): Wrapped {
  const needsGenres = wrapped.genres.length > 0 && wrapped.genres.every((row) => row.avgRating == null)
  const needsDirectors = wrapped.directors.length > 0 && wrapped.directors.every((row) => row.avgRating == null)
  if (!needsGenres && !needsDirectors) return wrapped

  const byId = new Map(movies.map((movie) => [movie.id, movie]))
  const ratingSums = new Map<string, { sum: number; count: number }>()
  for (const row of statuses) {
    if (row.status !== 'watched' || row.rating == null) continue
    const date = (row.watched_at ?? row.created_at).slice(0, 4)
    if (date !== String(wrapped.year)) continue
    const acc = ratingSums.get(row.movie_id) ?? { sum: 0, count: 0 }
    acc.sum += row.rating
    acc.count += 1
    ratingSums.set(row.movie_id, acc)
  }

  const avgForMovie = (movieId: string): number | null => {
    const acc = ratingSums.get(movieId)
    return acc && acc.count > 0 ? acc.sum / acc.count : null
  }

  const watchedInYear = [...new Set(statuses.filter((row) => row.status === 'watched' && (row.watched_at ?? row.created_at).slice(0, 4) === String(wrapped.year)).map((row) => row.movie_id))]
    .map((id) => byId.get(id))
    .filter((movie): movie is MovieDetails => movie != null)

  const genreStats = new Map<string, { sum: number; count: number }>()
  const directorStats = new Map<string, { sum: number; count: number }>()
  for (const movie of watchedInYear) {
    const rating = avgForMovie(movie.id)
    if (rating == null) continue
    for (const genre of movie.genres) {
      const acc = genreStats.get(genre) ?? { sum: 0, count: 0 }
      acc.sum += rating
      acc.count += 1
      genreStats.set(genre, acc)
    }
    if (movie.director) {
      const acc = directorStats.get(movie.director) ?? { sum: 0, count: 0 }
      acc.sum += rating
      acc.count += 1
      directorStats.set(movie.director, acc)
    }
  }

  const round1 = (acc: { sum: number; count: number } | undefined) => (acc && acc.count > 0 ? Math.round((acc.sum / acc.count) * 10) / 10 : null)
  const genres = needsGenres
    ? sortFavorites(
        wrapped.genres.map((row) => ({ ...row, avgRating: round1(genreStats.get(row.genre)) })),
        (row) => row.genre,
      )
    : wrapped.genres
  const directors = needsDirectors
    ? sortFavorites(
        wrapped.directors.map((row) => ({ ...row, avgRating: round1(directorStats.get(row.director)) })),
        (row) => row.director,
      )
    : wrapped.directors
  return { ...wrapped, genres, directors }
}

// Modo demo (sin base): el mismo resumen calculado con los estados guardados en el navegador.
export function localWrapped(movies: MovieDetails[], statuses: UserStatus[], year: number): Wrapped {
  const byId = new Map(movies.map((movie) => [movie.id, movie]))
  const seen = statuses
    .filter((row) => row.status === 'watched')
    .map((row) => ({ movie: byId.get(row.movie_id), rating: row.rating, date: (row.watched_at ?? row.created_at).slice(0, 10) }))
    .filter((row): row is { movie: MovieDetails; rating: number | null; date: string } => row.movie != null && row.date.startsWith(String(year)))
    .sort((a, b) => a.date.localeCompare(b.date))

  const groupRated = (entries: Array<{ key: string; rating: number | null }>) => {
    const map = new Map<string, { movies: number; sum: number; rated: number }>()
    for (const entry of entries) {
      const acc = map.get(entry.key) ?? { movies: 0, sum: 0, rated: 0 }
      acc.movies += 1
      if (entry.rating != null) {
        acc.sum += entry.rating
        acc.rated += 1
      }
      map.set(entry.key, acc)
    }
    return [...map.entries()].map(([key, acc]) => ({
      key,
      movies: acc.movies,
      avgRating: acc.rated > 0 ? Math.round((acc.sum / acc.rated) * 10) / 10 : null,
    }))
  }

  const byMonthMap = new Map<number, number>()
  for (const row of seen) {
    const month = Number(row.date.slice(5, 7))
    byMonthMap.set(month, (byMonthMap.get(month) ?? 0) + 1)
  }

  const genres = sortFavorites(
    groupRated(seen.flatMap((row) => row.movie.genres.map((genre) => ({ key: genre, rating: row.rating })))).map((item) => ({
      genre: item.key,
      movies: item.movies,
      avgRating: item.avgRating,
    })),
    (item) => item.genre,
  ).slice(0, 5)

  const directors = sortFavorites(
    groupRated(seen.filter((row) => Boolean(row.movie.director)).map((row) => ({ key: row.movie.director as string, rating: row.rating }))).map((item) => ({
      director: item.key,
      movies: item.movies,
      avgRating: item.avgRating,
    })),
    (item) => item.director,
  ).slice(0, 5)

  const topRated = seen
    .filter((row): row is { movie: MovieDetails; rating: number; date: string } => row.rating != null && row.rating > 0)
    .sort((a, b) => b.rating - a.rating || a.movie.id.localeCompare(b.movie.id))
    .slice(0, 5)
    .map((row) => ({ movieId: row.movie.id, rating: row.rating }))

  const at = (index: number) => (seen[index] ? { movieId: seen[index].movie.id, date: seen[index].date } : null)
  return {
    year,
    movies: seen.length,
    homeMovies: seen.length,
    cinemaMovies: 0,
    minutes: seen.reduce((sum, row) => sum + (row.movie.runtime ?? 0), 0),
    cinemaVisits: 0,
    togetherViews: 0,
    genres,
    directors,
    topRated,
    byMonth: [...byMonthMap.entries()].map(([month, views]) => ({ month, views })).sort((a, b) => a.month - b.month),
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

type EquivalenceRule = {
  minMinutes: number
  maxMinutes: number
  build: (minutes: number) => string
}

const plural = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n} ${many}`)

// Banco de equivalencias por duración para que cada exportación pueda variar.
const EQUIVALENCES: EquivalenceRule[] = [
  // Cortas (< 6 h)
  {
    minMinutes: 1,
    maxMinutes: 360,
    build: (m) => `Como escuchar ${plural(Math.max(1, Math.round(m / 45)), 'disco de vinilo entero', 'discos de vinilo seguidos')}.`,
  },
  {
    minMinutes: 60,
    maxMinutes: 480,
    build: (m) => `Equivale a ${plural(Math.max(1, Math.round(m / 90)), 'partido de fútbol', 'partidos de fútbol')} sin descuento.`,
  },
  {
    minMinutes: 90,
    maxMinutes: 600,
    build: (m) => `Lo mismo que ${plural(Math.max(1, Math.round(m / 180)), 'viaje en tren de Lisboa a Oporto', 'viajes en tren entre Lisboa y Oporto')}.`,
  },
  {
    minMinutes: 60,
    maxMinutes: 720,
    build: (m) => `Como ${plural(Math.max(1, Math.round(m / 120)), 'tarde de domingo con manta', 'tardes de domingo con manta y cotufas')}.`,
  },
  // Medias (5 h - 40 h)
  {
    minMinutes: 300,
    maxMinutes: 3600,
    build: (m) => `Como ${plural(Math.max(1, Math.round(m / 480)), 'vuelo directo de Lisboa a Nueva York', 'vuelos directos de Lisboa a Nueva York')}.`,
  },
  {
    minMinutes: 480,
    maxMinutes: 6000,
    build: (m) => {
      const runs = Math.max(1, Math.round(m / 684))
      return `Como ver la trilogía extendida de El Señor de los Anillos ${runs === 1 ? 'entera' : `${runs} veces`}.`
    },
  },
  {
    minMinutes: 480,
    maxMinutes: 4800,
    build: (m) => `Equivale a ${plural(Math.max(1, Math.round(m / 480)), 'jornada laboral completa', 'jornadas laborales completas')} viendo cine.`,
  },
  {
    minMinutes: 600,
    maxMinutes: 9000,
    build: (m) => {
      const sagas = Math.max(1, Math.round(m / 1179))
      return `Lo mismo que maratonear toda la saga de Harry Potter ${sagas === 1 ? 'de principio a fin' : `${sagas} veces`}.`
    },
  },
  // Largas (20 h+)
  {
    minMinutes: 1200,
    maxMinutes: Number.POSITIVE_INFINITY,
    build: (m) => {
      const days = Math.max(1, Math.round(m / 1440))
      return `Casi ${plural(days, 'día entero', 'días enteros')} sin apagar el proyector.`
    },
  },
  {
    minMinutes: 1500,
    maxMinutes: Number.POSITIVE_INFINITY,
    build: (m) => {
      const orbits = Math.max(1, Math.round(m / 2400))
      return `Como dar ${plural(orbits, 'vuelta completa al mundo en avión', 'vueltas al mundo en avión')}.`
    },
  },
  {
    minMinutes: 1800,
    maxMinutes: Number.POSITIVE_INFINITY,
    build: (m) => {
      const seasons = Math.max(1, Math.round(m / 600))
      return `Equivale a ${plural(seasons, 'temporada entera', 'temporadas enteras')} de una serie larga.`
    },
  },
  {
    minMinutes: 2400,
    maxMinutes: Number.POSITIVE_INFINITY,
    build: (m) => {
      const weekends = Math.max(1, Math.round(m / 2880))
      return `Como ${plural(weekends, 'fin de semana completo', 'fines de semana completos')} dentro de la sala.`
    },
  },
]

export function hoursEquivalences(minutes: number): string[] {
  if (minutes <= 0) return ['Todavía sin minutos acumulados frente a la pantalla.']
  const matching = EQUIVALENCES.filter((rule) => minutes >= rule.minMinutes && minutes <= rule.maxMinutes).map((rule) => rule.build(minutes))
  return matching.length > 0 ? matching : [hoursLine(minutes)]
}

export function pickHoursEquivalence(minutes: number, seed = 0): string {
  const options = hoursEquivalences(minutes)
  const index = Math.abs(Math.floor(seed)) % options.length
  return options[index]
}
