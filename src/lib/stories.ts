// Tarjetas del recuento: el mismo modelo pinta la pantalla y el video exportado.
import { busiestMonth, dayLabel, hoursLine, monthName, type Wrapped } from '@/lib/wrapped'
import { genreLabel } from '@/lib/genres'

export type StoryPoster = { title: string; poster: string | null }

export type Story =
  | { kind: 'total'; eyebrow: string; big: string; unit: string; note: string }
  | { kind: 'rank'; eyebrow: string; headline: string; rows: { label: string; value: number }[] }
  | { kind: 'directors'; eyebrow: string; headline: string; rows: { name: string; value: number; posters: StoryPoster[] }[] }
  | { kind: 'months'; eyebrow: string; headline: string; months: { label: string; value: number; top: boolean }[] }
  | { kind: 'ends'; eyebrow: string; first: StoryPoster & { date: string }; last: (StoryPoster & { date: string }) | null }
  | { kind: 'together'; eyebrow: string; big: string; unit: string; note: string }

const LETTERS = 'EFMAMJJASOND'

export function buildStories(
  wrapped: Wrapped,
  shared: boolean,
  lookup: (movieId: string) => StoryPoster | null,
  directorPosters: (director: string) => StoryPoster[],
): Story[] {
  const you = shared ? 'Su' : 'Tu'
  const stories: Story[] = [
    {
      kind: 'total',
      eyebrow: `${you} ${wrapped.year} en la sala`,
      big: String(wrapped.movies),
      unit: wrapped.movies === 1 ? 'película' : 'películas',
      note: hoursLine(wrapped.minutes),
    },
  ]
  const top = wrapped.directors[0]
  if (top) {
    const repeat = top.movies > 1
    stories.push({
      kind: 'directors',
      eyebrow: shared ? 'Sus directores favoritos' : 'Tus directores favoritos',
      headline: repeat ? `${lastName(top.director)}, otra vez` : lastName(top.director),
      rows: wrapped.directors.slice(0, 3).map((row) => ({ name: row.director, value: row.movies, posters: directorPosters(row.director).slice(0, 3) })),
    })
  }
  if (wrapped.genres.length > 0) {
    stories.push({
      kind: 'rank',
      eyebrow: shared ? 'Lo que más les gustó ver' : 'Lo que más te gustó ver',
      headline: genreLabel(wrapped.genres[0].genre),
      rows: wrapped.genres.map((row) => ({ label: genreLabel(row.genre), value: row.movies })),
    })
  }
  const busiest = busiestMonth(wrapped.byMonth)
  if (busiest && wrapped.byMonth.length > 1) {
    const views = new Map(wrapped.byMonth.map((row) => [row.month, row.views]))
    stories.push({
      kind: 'months',
      eyebrow: 'Mes a mes',
      headline: `${capitalize(monthName(busiest))} fue el mes más cinéfilo`,
      months: LETTERS.split('').map((label, index) => ({ label, value: views.get(index + 1) ?? 0, top: index + 1 === busiest })),
    })
  }
  const first = wrapped.first ? lookup(wrapped.first.movieId) : null
  if (wrapped.first && first) {
    const last = wrapped.last && wrapped.last.movieId !== wrapped.first.movieId ? lookup(wrapped.last.movieId) : null
    stories.push({
      kind: 'ends',
      eyebrow: last ? (shared ? 'Empezaron y terminaron con' : 'Empezaste y terminaste con') : shared ? 'Empezaron con' : 'Empezaste con',
      first: { ...first, date: dayLabel(wrapped.first.date) },
      last: last && wrapped.last ? { ...last, date: dayLabel(wrapped.last.date) } : null,
    })
  }
  if (wrapped.togetherViews > 0 || wrapped.cinemaVisits > 0) {
    const together = wrapped.togetherViews
    stories.push(
      together > 0
        ? {
            kind: 'together',
            eyebrow: 'Juntos',
            big: String(together),
            unit: together === 1 ? 'vez en el sofá los dos' : 'veces en el sofá los dos',
            note: wrapped.cinemaVisits > 0 ? `Y ${wrapped.cinemaVisits === 1 ? '1 ida' : `${wrapped.cinemaVisits} idas`} al cine.` : '',
          }
        : {
            kind: 'together',
            eyebrow: 'En el cine',
            big: String(wrapped.cinemaVisits),
            unit: wrapped.cinemaVisits === 1 ? 'ida al cine' : 'idas al cine',
            note: 'Palomitas incluidas, suponemos.',
          },
    )
  }
  return stories
}

function lastName(name: string): string {
  const parts = name.split(',')[0].trim().split(/\s+/)
  return parts.length > 1 ? parts.slice(1).join(' ') : parts[0]
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1)
}
