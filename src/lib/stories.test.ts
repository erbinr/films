import { describe, expect, it } from 'vitest'
import { buildStories } from './stories'
import { parseWrapped } from './wrapped'

const wrapped = parseWrapped(
  {
    movies: 6,
    home_movies: 4,
    cinema_movies: 2,
    minutes: 720,
    together_views: 2,
    cinema_visits: 2,
    top_genres: [
      { genre: 'Drama', movies: 4, avg_rating: 7.5 },
      { genre: 'Suspense', movies: 2, avg_rating: 9.2 },
    ],
    top_directors: [
      { director: 'Denis Villeneuve', movies: 2, avg_rating: 9.5 },
      { director: 'Greta Gerwig', movies: 3, avg_rating: 7.2 },
    ],
    top_rated: [
      { movie_id: 'a', rating: 9.5 },
      { movie_id: 'b', rating: 9 },
      { movie_id: 'c', rating: 8.5 },
      { movie_id: 'd', rating: 8 },
      { movie_id: 'e', rating: 7.5 },
    ],
    by_month: [
      { month: 3, views: 2 },
      { month: 8, views: 4 },
    ],
    first: { movie_id: 'a', date: '2026-01-03' },
    last: { movie_id: 'b', date: '2026-12-11' },
  },
  2026,
)

describe('buildStories', () => {
  it('arma las 7 tarjetas en orden con desglose casa+cine, horas, top 4, favoritos, meses, extremos y resumen', () => {
    const stories = buildStories(wrapped, true, (id) => ({ title: id.toUpperCase(), poster: null }), () => [], { seed: 1 })
    expect(stories.map((story) => story.kind)).toEqual(['total', 'hours', 'top4', 'favorites', 'months', 'ends', 'summary'])
    expect(stories[0]).toMatchObject({ eyebrow: 'Su 2026 en la sala', total: 6, homeMovies: 4, cinemaMovies: 2, popcorn: true })
    expect(stories[1]).toMatchObject({ kind: 'hours', hours: 12 })
    expect(stories[2]).toMatchObject({ kind: 'top4', headline: 'Top 4 películas' })
    if (stories[2].kind === 'top4') expect(stories[2].items).toHaveLength(4)
    expect(stories[3]).toMatchObject({
      kind: 'favorites',
      genre: { name: 'Suspenso', movies: 2, avgRating: 9.2 },
      director: { name: 'Denis Villeneuve', movies: 2, avgRating: 9.5 },
    })
    expect(stories[4]).toMatchObject({ kind: 'months', headline: 'Agosto fue el mes más cinéfilo', totalViews: 6 })
    expect(stories[5]).toMatchObject({
      kind: 'ends',
      eyebrow: 'Empezaron y terminaron con',
      first: { title: 'A', date: '3 de enero' },
      last: { title: 'B', date: '11 de diciembre' },
    })
    expect(stories[6]).toMatchObject({
      kind: 'summary',
      movies: 6,
      homeMovies: 4,
      cinemaMovies: 2,
      hours: 12,
      busiestMonth: { name: 'Agosto', views: 4 },
    })
  })

  it('cambia la equivalencia de horas al variar la semilla', () => {
    const s1 = buildStories(wrapped, false, (id) => ({ title: id, poster: null }), () => [], { seed: 0 })
    const s2 = buildStories(wrapped, false, (id) => ({ title: id, poster: null }), () => [], { seed: 1 })
    const h1 = s1.find((s) => s.kind === 'hours')
    const h2 = s2.find((s) => s.kind === 'hours')
    expect(h1?.kind === 'hours' && h2?.kind === 'hours' && h1.equivalence !== h2.equivalence).toBe(true)
  })

  it('sin visionados solo queda el total', () => {
    expect(buildStories(parseWrapped({}, 2026), false, () => null, () => []).map((story) => story.kind)).toEqual(['total'])
  })
})
