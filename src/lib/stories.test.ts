import { describe, expect, it } from 'vitest'
import { buildStories } from './stories'
import { parseWrapped } from './wrapped'

const wrapped = parseWrapped(
  {
    movies: 4,
    minutes: 600,
    together_views: 2,
    cinema_visits: 1,
    top_genres: [{ genre: 'Suspense', movies: 2 }],
    top_directors: [{ director: 'Denis Villeneuve', movies: 2 }, { director: 'Greta Gerwig', movies: 1 }],
    by_month: [{ month: 3, views: 1 }, { month: 8, views: 3 }],
    first: { movie_id: 'a', date: '2026-01-03' },
    last: { movie_id: 'b', date: '2026-12-11' },
  },
  2026,
)

describe('buildStories', () => {
  it('arma las tarjetas en orden y en plural del hogar', () => {
    const stories = buildStories(wrapped, true, (id) => ({ title: id.toUpperCase(), poster: null }), () => [])
    expect(stories.map((story) => story.kind)).toEqual(['total', 'directors', 'rank', 'months', 'ends', 'together'])
    expect(stories[0]).toMatchObject({ eyebrow: 'Su 2026 en la sala', big: '4', unit: 'películas' })
    expect(stories[1]).toMatchObject({ headline: 'Villeneuve, otra vez' })
    expect(stories[2]).toMatchObject({ headline: 'Suspenso' })
    expect(stories[3]).toMatchObject({ headline: 'Agosto fue el mes más cinéfilo' })
    expect(stories[4]).toMatchObject({ eyebrow: 'Empezaron y terminaron con', first: { title: 'A', date: '3 de enero' } })
    expect(stories[5]).toMatchObject({ big: '2', note: 'Y 1 ida al cine.' })
  })
  it('sin visionados solo queda el total', () => {
    expect(buildStories(parseWrapped({}, 2026), false, () => null, () => []).map((story) => story.kind)).toEqual(['total'])
  })
})
