import { describe, expect, it } from 'vitest'
import { readBearer, tokenMatches } from './auth'
import {
  mapProvider,
  mapWatchRegion,
  parseIngestBody,
  parseRefreshDays,
  pickCountry,
  pickEnglishTrailer,
  pickSearchHit,
  planSuggestions,
  translationTitle,
} from './tmdb'

describe('mapProvider', () => {
  it('mapea los proveedores conocidos y slugifica el resto', () => {
    expect(mapProvider(8, 'Netflix')).toBe('netflix')
    expect(mapProvider(9, 'Amazon Prime Video')).toBe('prime')
    expect(mapProvider(119, 'Amazon Prime Video with Ads')).toBe('prime')
    expect(mapProvider(350, 'Apple TV Plus')).toBe('appletv_plus')
    expect(mapProvider(2, 'Apple TV')).toBe('appletv_store')
    expect(mapProvider(384, 'HBO Max')).toBe('hbo_max')
  })
})

describe('mapWatchRegion', () => {
  it('traduce flatrate, rent y buy y no duplica Prime', () => {
    const rows = mapWatchRegion({

      link: 'https://www.justwatch.com/pt/filme/f1',
      flatrate: [
        { provider_id: 9, provider_name: 'Amazon Prime Video' },
        { provider_id: 119, provider_name: 'Amazon Prime Video with Ads' },
      ],
      rent: [{ provider_id: 2, provider_name: 'Apple TV' }],
      buy: [{ provider_id: 2, provider_name: 'Apple TV' }],
    })
    expect(rows.map((row) => `${row.provider}:${row.type}`)).toEqual([
      'prime:subscription',
      'appletv_store:rent',
      'appletv_store:buy',
    ])
    expect(rows[0]?.url).toContain('justwatch.com')
    expect(rows.every((row) => row.country === 'PT')).toBe(true)
    const ve = mapWatchRegion(
      { flatrate: [{ provider_id: 384, provider_name: 'HBO Max' }] },
      'VE',
    )
    expect(ve).toEqual([
      expect.objectContaining({ provider: 'hbo_max', country: 'VE', type: 'subscription' }),
    ])
  })
})

describe('pickSearchHit', () => {
  it('prefiere el año exacto', () => {
    const hit = pickSearchHit(
      [
        { id: 1, title: 'F1', release_date: '2001-01-01' },
        { id: 911430, title: 'F1', original_title: 'F1', release_date: '2025-06-27' },
      ],
      'F1',
      2025,
    )
    expect(hit?.id).toBe(911430)
  })
})

describe('translationTitle', () => {
  it('prefiere el país pedido y si no hay usa otro del mismo idioma', () => {
    const rows = [
      { iso_639_1: 'es', iso_3166_1: 'MX', data: { title: 'Duna: Parte dos' } },
      { iso_639_1: 'pt', iso_3166_1: 'BR', data: { title: 'Duna: Parte Dois' } },
      { iso_639_1: 'en', iso_3166_1: 'US', data: { title: 'Dune: Part Two' } },
    ]
    expect(translationTitle(rows, 'es', ['ES', 'MX'])).toBe('Duna: Parte dos')
    expect(translationTitle(rows, 'pt', ['PT', 'BR'])).toBe('Duna: Parte Dois')
    expect(translationTitle(rows, 'en', ['US', 'GB'])).toBe('Dune: Part Two')
  })
})

describe('pickEnglishTrailer', () => {
  it('elige el tráiler oficial de YouTube en inglés', () => {
    const url = pickEnglishTrailer([
      { site: 'YouTube', type: 'Teaser', key: 'teaser', iso_639_1: 'en', official: true, name: 'Teaser' },
      { site: 'YouTube', type: 'Trailer', key: 'es', iso_639_1: 'es', official: true, name: 'Tráiler' },
      {
        site: 'YouTube',
        type: 'Trailer',
        key: 'en',
        iso_639_1: 'en',
        official: true,
        name: 'Official Trailer',
        published_at: '2025-01-01',
      },
    ])
    expect(url).toBe('https://www.youtube.com/watch?v=en')
  })
})

describe('planSuggestions', () => {
  it('pone delante lo recién ingestado y empuja el resto', () => {
    const plan = planSuggestions(
      [
        { movie_id: 'old', position: 1 },
        { movie_id: 'keep', position: 2 },
      ],
      [{ movie_id: 'old', reason: 'Otra vez' }],
    )
    expect(plan).toEqual([
      { movie_id: 'old', position: 1, reason: 'Otra vez', exists: true },
      { movie_id: 'keep', position: 2, reason: null, exists: true },
    ])
  })
})

describe('parseIngestBody', () => {
  it('acepta un título con nota y rechaza un cuerpo vacío', () => {
    const ok = parseIngestBody({
      mark_as_suggestion_for: '2026-11-14',
      movies: [{ title: 'F1', year: 2025, imdb_rating: 7.6, rt_score: 82, reason: 'Velocidad.' }],
    })
    expect('body' in ok && ok.body.movies[0]?.title).toBe('F1')
    expect('error' in parseIngestBody({ movies: [] })).toBe(true)
    expect('error' in parseRefreshDays({ older_than_days: 181 })).toBe(true)
    expect('days' in parseRefreshDays({}) && parseRefreshDays({}).days).toBe(7)
  })
})

describe('bearer', () => {
  it('lee el token y lo compara sin depender del orden de los bytes', async () => {
    expect(readBearer('Bearer secreto')).toBe('secreto')
    expect(readBearer('Basic secreto')).toBeNull()
    await expect(tokenMatches('secreto', 'secreto')).resolves.toBe(true)
    await expect(tokenMatches('otro', 'secreto')).resolves.toBe(false)
  })
})

describe('pickCountry', () => {
  it('prefiere el país de origen y toma su nombre de production_countries', () => {
    expect(
      pickCountry({
        origin_country: ['gb'],
        production_countries: [
          { iso_3166_1: 'US', name: 'United States of America' },
          { iso_3166_1: 'GB', name: 'United Kingdom' },
        ],
      }),
    ).toEqual({ code: 'GB', name: 'United Kingdom' })
  })

  it('usa el primer país de producción si no hay origen', () => {
    expect(pickCountry({ production_countries: [{ iso_3166_1: 'FR', name: 'France' }] })).toEqual({ code: 'FR', name: 'France' })
  })

  it('devuelve vacío si TMDB no da un código válido', () => {
    expect(pickCountry({})).toEqual({ code: null, name: null })
    expect(pickCountry({ origin_country: ['XYZ'], production_countries: [{ iso_3166_1: '' }] })).toEqual({ code: null, name: null })
  })
})
