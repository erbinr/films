import type { MovieDetails, UserStatus } from '@/lib/types'

export function bothWatchlists(movies: MovieDetails[], mine: UserStatus[], partner: UserStatus[]): MovieDetails[] {
  const theirs = new Set(partner.filter((row) => row.status === 'watchlist').map((row) => row.movie_id))
  const mineIds = new Set(mine.filter((row) => row.status === 'watchlist').map((row) => row.movie_id))
  return movies.filter((movie) => mineIds.has(movie.id) && theirs.has(movie.id))
}

export function bothLoved(movies: MovieDetails[], mine: UserStatus[], partner: UserStatus[], minRating = 8): MovieDetails[] {
  const score = (rows: UserStatus[]) =>
    new Map(rows.filter((row) => row.status === 'watched' && row.rating != null && row.rating >= minRating).map((row) => [row.movie_id, row.rating as number]))
  const mineLoved = score(mine)
  const theirs = score(partner)
  return movies.filter((movie) => mineLoved.has(movie.id) && theirs.has(movie.id))
}

export type WatchlistMode = 'ours' | 'mine'

export type HouseholdWatchlistEntry = {
  movieId: string
  /** Miembros que la tienen en Para ver (el usuario actual incluido si es el caso). */
  wantedBy: string[]
  /** Miembros que ya la han visto. */
  watchedBy: string[]
  /** Miembros que la han marcado como «No me interesa». */
  notInterestedBy: string[]
  /** Cuándo la añadió a Para ver el primero que lo hizo. */
  addedAt: string
}

// Para ver del hogar: la unión de las listas de todos, sin repetir. Sale si alguien la quiere ver y no la ha
// visto todo el hogar. Quién la quiere, quién la vio y a quién no le interesa van en cada entrada.
export function householdWatchlist(mine: UserStatus[], partner: UserStatus[], meId: string): HouseholdWatchlistEntry[] {
  const all = [...mine, ...partner]
  const members = new Set<string>([meId, ...partner.map((row) => row.user_id)])
  const byMovie = new Map<string, HouseholdWatchlistEntry>()
  for (const row of all) {
    if (row.status !== 'watchlist') continue
    const entry = byMovie.get(row.movie_id)
    if (entry) {
      if (!entry.wantedBy.includes(row.user_id)) entry.wantedBy.push(row.user_id)
      if (row.created_at < entry.addedAt) entry.addedAt = row.created_at
      continue
    }
    byMovie.set(row.movie_id, {
      movieId: row.movie_id,
      wantedBy: [row.user_id],
      watchedBy: [],
      notInterestedBy: [],
      addedAt: row.created_at,
    })
  }
  for (const row of all) {
    const entry = byMovie.get(row.movie_id)
    if (!entry) continue
    if (row.status === 'watched' && !entry.watchedBy.includes(row.user_id)) entry.watchedBy.push(row.user_id)
    if (row.status === 'not_interested' && !entry.notInterestedBy.includes(row.user_id)) entry.notInterestedBy.push(row.user_id)
  }
  return [...byMovie.values()]
    .filter((entry) => entry.watchedBy.length < members.size)
    .sort((a, b) => b.addedAt.localeCompare(a.addedAt))
}

export function readWatchlistMode(storage: Pick<Storage, 'getItem'> | null): WatchlistMode {
  try {
    return storage?.getItem(WATCHLIST_MODE_KEY) === 'mine' ? 'mine' : 'ours'
  } catch {
    return 'ours'
  }
}

export function writeWatchlistMode(storage: Pick<Storage, 'setItem'> | null, mode: WatchlistMode) {
  try {
    storage?.setItem(WATCHLIST_MODE_KEY, mode)
  } catch {
    // modo privado sin almacenamiento: se queda en memoria
  }
}

export const WATCHLIST_MODE_KEY = 'films.watchlist.mode'

// Quién la quiere ver y si alguien ya la vio. El resto de miembros aparece como «la otra persona»,
// igual que en Recuento, hasta que los perfiles tengan nombre.
export function householdNote(entry: HouseholdWatchlistEntry | undefined, meId: string): string | null {
  if (!entry) return null
  const mine = entry.wantedBy.includes(meId)
  const others = entry.wantedBy.filter((id) => id !== meId).length
  const wanted = mine && others > 0 ? 'La queréis ver los dos' : mine ? 'La quieres ver tú' : 'La quiere ver la otra persona'
  const notes = [wanted]
  if (entry.watchedBy.includes(meId)) notes.push('tú ya la viste')
  else if (entry.watchedBy.length > 0) notes.push('la otra persona ya la vio')
  if (entry.notInterestedBy.includes(meId)) notes.push('la marcaste como «No me interesa»')
  return notes.join(', ')
}

// Qué ha hecho con esta película el resto del hogar, para la ficha.
export function partnerStatusNote(rows: UserStatus[]): string | null {
  const watched = rows.find((row) => row.status === 'watched')
  if (watched) {
    return watched.rating != null ? `La otra persona la vio y le puso un ${watched.rating}.` : 'La otra persona ya la vio.'
  }
  if (rows.some((row) => row.status === 'watchlist')) return 'La otra persona la tiene en Para ver.'
  if (rows.some((row) => row.status === 'not_interested')) return 'A la otra persona no le interesa.'
  return null
}
