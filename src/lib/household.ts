import { formatRating } from '@/lib/format'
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

// Nombre con el que se nombra a otro miembro. Sin nombre guardado (o sin migración films_0012): «la otra persona».
export type NameOf = (userId: string) => string | null

const OTHER = 'la otra persona'

function othersLabel(ids: string[], nameOf: NameOf): string {
  const names = ids.map((id) => nameOf(id) ?? OTHER)
  const unique = [...new Set(names)]
  if (unique.length <= 1) return unique[0] ?? OTHER
  return `${unique.slice(0, -1).join(', ')} y ${unique.at(-1)}`
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

// Quién la quiere ver y si alguien ya la vio.
export function householdNote(entry: HouseholdWatchlistEntry | undefined, meId: string, nameOf: NameOf = () => null): string | null {
  if (!entry) return null
  const mine = entry.wantedBy.includes(meId)
  const others = entry.wantedBy.filter((id) => id !== meId)
  const wanted =
    mine && others.length > 0
      ? others.length === 1 && nameOf(others[0]) == null
        ? 'La quieren ver los dos'
        : `La quieren ver tú y ${othersLabel(others, nameOf)}`
      : mine
        ? 'La quieres ver tú'
        : `La quiere ver ${othersLabel(others, nameOf)}`
  const notes = [wanted]
  if (entry.watchedBy.includes(meId)) notes.push('tú ya la viste')
  else if (entry.watchedBy.length > 0) notes.push(`${othersLabel(entry.watchedBy, nameOf)} ya la vio`)
  if (entry.notInterestedBy.includes(meId)) notes.push('la marcaste como «No me interesa»')
  return notes.join(', ')
}

// Qué ha hecho con esta película el resto del hogar, para la ficha.
export function partnerStatusNote(rows: UserStatus[], nameOf: NameOf = () => null): string | null {
  const watched = rows.find((row) => row.status === 'watched')
  if (watched) {
    const who = capitalize(nameOf(watched.user_id) ?? OTHER)
    return watched.rating != null ? `${who} la vio y le puso un ${formatRating(watched.rating)}.` : `${who} ya la vio.`
  }
  const wanted = rows.find((row) => row.status === 'watchlist')
  if (wanted) return `${capitalize(nameOf(wanted.user_id) ?? OTHER)} la tiene en Para ver.`
  const skipped = rows.find((row) => row.status === 'not_interested')
  if (skipped) return `A ${nameOf(skipped.user_id) ?? OTHER} no le interesa.`
  return null
}
