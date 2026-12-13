// Tarjetas del recuento: el mismo modelo pinta la pantalla, el video exportado y la foto resumen.
import { busiestMonth, dayLabel, monthName, pickHoursEquivalence, type Wrapped } from '@/lib/wrapped'
import { genreLabel } from '@/lib/genres'

export type StoryPoster = { title: string; poster: string | null }
export type RatedStoryPoster = StoryPoster & { rating: number }

export type FavoriteGenre = { name: string; movies: number; avgRating: number | null }
export type FavoriteDirector = { name: string; movies: number; avgRating: number | null; posters: StoryPoster[] }

export type SummaryStory = {
  kind: 'summary'
  eyebrow: string
  year: number
  shared: boolean
  movies: number
  homeMovies: number
  cinemaMovies: number
  hours: number
  equivalence: string
  top4: RatedStoryPoster[]
  favoriteGenre: FavoriteGenre | null
  favoriteDirector: { name: string; movies: number; avgRating: number | null } | null
  busiestMonth: { name: string; views: number } | null
  first: (StoryPoster & { date: string }) | null
  last: (StoryPoster & { date: string }) | null
}

export type Story =
  | {
      kind: 'total'
      eyebrow: string
      total: number
      homeMovies: number
      cinemaMovies: number
      unit: string
      popcorn: true
    }
  | {
      kind: 'hours'
      eyebrow: string
      hours: number
      minutes: number
      unit: string
      equivalence: string
      daysNote: string
    }
  | {
      kind: 'top4'
      eyebrow: string
      headline: string
      items: RatedStoryPoster[]
    }
  | {
      kind: 'favorites'
      eyebrow: string
      genre: FavoriteGenre | null
      director: FavoriteDirector | null
    }
  | {
      kind: 'months'
      eyebrow: string
      headline: string
      totalViews: number
      months: { label: string; value: number; top: boolean }[]
    }
  | {
      kind: 'ends'
      eyebrow: string
      first: StoryPoster & { date: string }
      last: (StoryPoster & { date: string }) | null
    }
  | SummaryStory

const LETTERS = 'EFMAMJJASOND'

export function buildStories(
  wrapped: Wrapped,
  shared: boolean,
  lookup: (movieId: string) => StoryPoster | null,
  directorPosters: (director: string) => StoryPoster[],
  options?: { seed?: number },
): Story[] {
  const you = shared ? 'Su' : 'Tu'
  const seed = options?.seed ?? wrapped.year + wrapped.movies * 7 + wrapped.minutes
  const totalMovies = wrapped.movies
  const hours = Math.round(wrapped.minutes / 60)
  const equivalence = pickHoursEquivalence(wrapped.minutes, seed)

  // 1. Total de películas (en casa + en el cine) con cotufas cayendo
  const stories: Story[] = [
    {
      kind: 'total',
      eyebrow: `${you} ${wrapped.year} en la sala`,
      total: totalMovies,
      homeMovies: wrapped.homeMovies,
      cinemaMovies: wrapped.cinemaMovies,
      unit: totalMovies === 1 ? 'película vista' : 'películas vistas',
      popcorn: true,
    },
  ]

  if (totalMovies <= 0) return stories

  // 2. Horas totales + equivalencias según duración
  if (wrapped.minutes > 0) {
    const days = wrapped.minutes / 1440
    const daysNote =
      days >= 1
        ? `${days.toLocaleString('es-ES', { maximumFractionDigits: 1 })} días con las luces apagadas`
        : `${wrapped.minutes} minutos frente a la pantalla`
    stories.push({
      kind: 'hours',
      eyebrow: shared ? 'Tiempo en la sala' : 'Tu tiempo en la sala',
      hours: Math.max(1, hours),
      minutes: wrapped.minutes,
      unit: Math.max(1, hours) === 1 ? 'hora de cine' : 'horas de cine',
      equivalence,
      daysNote,
    })
  }

  // 3. Top 4 películas (dinámico)
  const top4: RatedStoryPoster[] = wrapped.topRated
    .map((item) => {
      const poster = lookup(item.movieId)
      return poster ? { ...poster, rating: item.rating } : null
    })
    .filter((item): item is RatedStoryPoster => item != null)
    .slice(0, 4)

  if (top4.length > 0) {
    stories.push({
      kind: 'top4',
      eyebrow: shared ? 'Sus favoritas del año' : 'Tus favoritas del año',
      headline: top4.length >= 4 ? 'Top 4 películas' : `Top ${top4.length} ${top4.length === 1 ? 'película' : 'películas'}`,
      items: top4,
    })
  }

  // 4. Género y director favorito (cruce cantidad + puntuación, priorizando puntuación)
  const favGenreRow = wrapped.genres[0] ?? null
  const favDirectorRow = wrapped.directors[0] ?? null
  const favoriteGenre: FavoriteGenre | null = favGenreRow
    ? { name: genreLabel(favGenreRow.genre), movies: favGenreRow.movies, avgRating: favGenreRow.avgRating }
    : null
  const favoriteDirector: FavoriteDirector | null = favDirectorRow
    ? {
        name: favDirectorRow.director,
        movies: favDirectorRow.movies,
        avgRating: favDirectorRow.avgRating,
        posters: directorPosters(favDirectorRow.director).slice(0, 3),
      }
    : null

  if (favoriteGenre || favoriteDirector) {
    stories.push({
      kind: 'favorites',
      eyebrow: shared ? 'Sus favoritos por nota y veces' : 'Tus favoritos por nota y veces',
      genre: favoriteGenre,
      director: favoriteDirector,
    })
  }

  // 5a. Mes a mes con números arriba de cada barra (casa + cine)
  const busiest = busiestMonth(wrapped.byMonth)
  const viewsByMonth = new Map(wrapped.byMonth.map((row) => [row.month, row.views]))
  const totalViews = wrapped.byMonth.reduce((sum, row) => sum + row.views, 0)
  if (busiest && wrapped.byMonth.length > 0) {
    stories.push({
      kind: 'months',
      eyebrow: 'Mes a mes · Casa + cine',
      headline: `${capitalize(monthName(busiest))} fue el mes más cinéfilo`,
      totalViews,
      months: LETTERS.split('').map((label, index) => ({
        label,
        value: viewsByMonth.get(index + 1) ?? 0,
        top: index + 1 === busiest,
      })),
    })
  }

  // 5b. Primera y última película vista (las dos visibles dinámicamente)
  const firstPoster = wrapped.first ? lookup(wrapped.first.movieId) : null
  const firstEnd = wrapped.first && firstPoster ? { ...firstPoster, date: dayLabel(wrapped.first.date) } : null
  const lastPoster = wrapped.last && wrapped.first && wrapped.last.movieId !== wrapped.first.movieId ? lookup(wrapped.last.movieId) : null
  const lastEnd = wrapped.last && lastPoster ? { ...lastPoster, date: dayLabel(wrapped.last.date) } : null

  if (firstEnd) {
    stories.push({
      kind: 'ends',
      eyebrow: lastEnd
        ? shared
          ? 'Empezaron y terminaron con'
          : 'Empezaste y terminaste con'
        : shared
          ? 'Empezaron con'
          : 'Empezaste con',
      first: firstEnd,
      last: lastEnd,
    })
  }

  // 6. Resumen final descargable como foto
  stories.push({
    kind: 'summary',
    eyebrow: `${you} resumen ${wrapped.year}`,
    year: wrapped.year,
    shared,
    movies: totalMovies,
    homeMovies: wrapped.homeMovies,
    cinemaMovies: wrapped.cinemaMovies,
    hours: Math.max(0, hours),
    equivalence,
    top4,
    favoriteGenre,
    favoriteDirector: favoriteDirector
      ? { name: favoriteDirector.name, movies: favoriteDirector.movies, avgRating: favoriteDirector.avgRating }
      : null,
    busiestMonth: busiest ? { name: capitalize(monthName(busiest)), views: viewsByMonth.get(busiest) ?? 0 } : null,
    first: firstEnd,
    last: lastEnd,
  })

  return stories
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1)
}
