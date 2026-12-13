// Repaso de vistas del año: películas marcadas como vistas que no están en el diario (films_watch_events)
// y que por eso el recuento no cuenta. Quien repasa elige cuáles vio este año, en casa o en el cine,
// y se apuntan con una fecha del año que se puede cambiar.

import type { UserStatus } from '@/lib/types'
import type { WatchVenue } from '@/lib/watch-log'

/** Una fila del diario, lo justo para saber quién tiene apuntada cada película. */
export type DiaryMark = { userId: string; movieId: string }

/** Lo que se ha decidido para una película en el repaso. null = no la vieron este año (no se apunta). */
export type ReviewChoice = { venue: WatchVenue; day: string } | null

// Vistas de `userId` que no tienen ningún visionado suyo en el diario. Primero las marcadas más recientemente.
export function reviewCandidates(statuses: UserStatus[], diary: DiaryMark[], userId: string): UserStatus[] {
  const logged = new Set(diary.filter((mark) => mark.userId === userId).map((mark) => mark.movieId))
  return statuses
    .filter((row) => row.user_id === userId && row.status === 'watched' && !logged.has(row.movie_id))
    .sort((a, b) => (b.watched_at ?? b.created_at).localeCompare(a.watched_at ?? a.created_at) || a.movie_id.localeCompare(b.movie_id))
}

// Hash FNV-1a de 32 bits: misma película y mismo año dan siempre el mismo día (no salta al recargar).
function hash(text: string): number {
  let value = 0x811c9dc5
  for (let index = 0; index < text.length; index += 1) {
    value ^= text.charCodeAt(index)
    value = Math.imul(value, 0x01000193)
  }
  return value >>> 0
}

// Día «al azar» del año para una película, entre el 1 de enero y hoy (o el 31 de diciembre si el año ya pasó).
export function randomDayInYear(movieId: string, year: number, today: string): string {
  const start = Date.UTC(year, 0, 1)
  const yearEnd = Date.UTC(year, 11, 31)
  const todayMs = Date.parse(`${today}T00:00:00Z`)
  const end = Math.max(start, Math.min(yearEnd, Number.isNaN(todayMs) ? yearEnd : todayMs))
  const days = Math.round((end - start) / 86_400_000) + 1
  const offset = hash(`${movieId}|${year}`) % days
  return new Date(start + offset * 86_400_000).toISOString().slice(0, 10)
}

// Miembros del hogar a los que también se les apunta el visionado: lo permiten, la tienen como vista
// y aún no la tienen en su diario. Así no se duplica si el otro ya hizo su propio repaso.
export function companionsFor(
  movieId: string,
  memberIds: string[],
  partnerStatuses: UserStatus[],
  diary: DiaryMark[],
): string[] {
  return memberIds.filter(
    (memberId) =>
      partnerStatuses.some((row) => row.user_id === memberId && row.movie_id === movieId && row.status === 'watched') &&
      !diary.some((mark) => mark.userId === memberId && mark.movieId === movieId),
  )
}

// Solo lo que se marcó como visto este año, con un día válido dentro del año y no posterior a hoy.
export function chosenEntries(choices: Record<string, ReviewChoice>, year: number, today: string): { movieId: string; venue: WatchVenue; day: string }[] {
  const prefix = `${year}-`
  return Object.entries(choices)
    .filter((entry): entry is [string, NonNullable<ReviewChoice>] => entry[1] !== null)
    .filter(([, choice]) => choice.day.startsWith(prefix) && choice.day <= today)
    .map(([movieId, choice]) => ({ movieId, venue: choice.venue, day: choice.day }))
}
