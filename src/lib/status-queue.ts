import type { UserStatus, WatchStatus } from '@/lib/types'

// Estado que se quiere dejar guardado para una película. `null` = quitarla de las listas.
export type DesiredStatus = {
  status: WatchStatus
  rating: number | null
  watchedAt: string | null
}

export type PendingStatus = {
  userId: string
  movieId: string
  desired: DesiredStatus | null
  queuedAt: string
}

// Solo cuenta la última intención por película: si se marca «Para ver» y luego «Vista» sin red,
// al volver la conexión se manda «Vista» una vez.
export function enqueueStatus(queue: PendingStatus[], op: PendingStatus): PendingStatus[] {
  return [...queue.filter((item) => !(item.userId === op.userId && item.movieId === op.movieId)), op]
}

export function pendingFor(queue: PendingStatus[], userId: string): PendingStatus[] {
  return queue.filter((item) => item.userId === userId)
}

// Aplica lo pendiente sobre lo que devolvió el servidor, para que la interfaz no «deshaga»
// lo que se marcó sin conexión mientras no se haya enviado.
export function overlayPending(statuses: UserStatus[], queue: PendingStatus[], userId: string): UserStatus[] {
  const mine = pendingFor(queue, userId)
  if (mine.length === 0) return statuses
  const touched = new Set(mine.map((item) => item.movieId))
  const kept = statuses.filter((row) => !touched.has(row.movie_id))
  const byMovie = new Map(statuses.map((row) => [row.movie_id, row]))
  const added = mine
    .filter((item) => item.desired != null)
    .map((item) => localStatusRow(userId, item.movieId, item.desired as DesiredStatus, byMovie.get(item.movieId), item.queuedAt))
  return [...kept, ...added]
}

export function localStatusRow(
  userId: string,
  movieId: string,
  desired: DesiredStatus,
  current: UserStatus | undefined,
  now: string,
): UserStatus {
  return {
    id: current?.id ?? `pending-${movieId}`,
    user_id: userId,
    movie_id: movieId,
    status: desired.status,
    rating: desired.rating,
    watched_at: desired.watchedAt,
    created_at: current?.created_at ?? now,
  }
}

// supabase-js no lanza en un fallo de red: devuelve un error cuyo mensaje es el del fetch.
export function isNetworkFailure(error: unknown, online = typeof navigator === 'undefined' ? true : navigator.onLine): boolean {
  if (!online) return true
  if (!error || typeof error !== 'object') return false
  const text = [
    'message' in error ? String((error as { message?: unknown }).message ?? '') : '',
    'detail' in error ? String((error as { detail?: unknown }).detail ?? '') : '',
  ].join(' ')
  return /failed to fetch|networkerror|load failed|network request failed|fetch failed/i.test(text)
}
