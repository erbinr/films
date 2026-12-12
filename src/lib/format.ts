export function todayInLisbon(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Lisbon',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
}

export function formatLongDate(isoDate: string): string {
  const date = new Date(`${isoDate}T12:00:00Z`)
  return new Intl.DateTimeFormat('es-ES', {
    day: 'numeric',
    month: 'long',
    timeZone: 'Europe/Lisbon',
  }).format(date)
}

export function formatScore(value: number): string {
  return new Intl.NumberFormat('es-ES', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(value)
}

export function formatEuro(value: number): string {
  return new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' }).format(value)
}

export function formatRuntime(minutes: number | null): string | null {
  if (minutes == null) return null
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (hours <= 0) return `${rest} min`
  if (rest === 0) return `${hours} h`
  return `${hours} h ${rest} min`
}

// IMDb y RT primero; si no hay ninguna, Metacritic; y si tampoco, TMDB.
export function visibleRatings(movie: {
  imdb_rating: number | null
  rt_score: number | null
  metascore?: number | null
  tmdb_vote_average: number | null
}): { imdb: number | null; rt: number | null; metascore: number | null; tmdb: number | null } {
  const critics = movie.imdb_rating != null || movie.rt_score != null
  const metascore = !critics && movie.metascore != null && Number.isFinite(movie.metascore) ? movie.metascore : null
  const tmdb = Number.isFinite(movie.tmdb_vote_average) && (movie.tmdb_vote_average ?? 0) > 0 ? movie.tmdb_vote_average : null
  return { imdb: movie.imdb_rating, rt: movie.rt_score, metascore, tmdb: critics || metascore != null ? null : tmdb }
}

export function asNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

/** Nota de quien mira, con coma decimal si la tiene: 8 → «8», 7.5 → «7,5». */
export function formatRating(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toLocaleString('es-ES', { maximumFractionDigits: 1 })
}

/** Duración compacta para la línea de datos: «2 h 24», «1 h», «95 min». */
export function formatRuntimeShort(minutes: number | null): string | null {
  if (minutes == null || minutes <= 0) return null
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (hours <= 0) return `${rest} min`
  return rest === 0 ? `${hours} h` : `${hours} h ${String(rest).padStart(2, '0')}`
}
