import { describe, expect, it } from 'vitest'
import { diffAvailability, offerFilter, parseContentRangeTotal } from './db'
import { pickEnglishTrailer, parseRefreshBody, type AvailabilityDraft, type TmdbVideo } from './tmdb'
import { draftFromDetails, localizedTitles, movieDetailsPath } from './tmdb-client'

describe('ficha de TMDB en una sola petición', () => {
  it('ingest pide traducciones y vídeos; refresco, solo vídeos', () => {
    expect(movieDetailsPath(603, 'ingest')).toBe(
      '/movie/603?language=es-ES&append_to_response=credits,external_ids,translations,watch/providers,videos&include_video_language=en,null',
    )
    expect(movieDetailsPath(603, 'refresh')).toBe(
      '/movie/603?language=es-ES&append_to_response=credits,external_ids,watch/providers,videos&include_video_language=en,null',
    )
  })

  it('el tráiler del append (en + sin idioma) es el mismo que con /videos?language=en-US aparte', () => {
    const english: TmdbVideo[] = [
      { site: 'YouTube', type: 'Teaser', key: 'teaser', iso_639_1: 'en', official: true },
      { site: 'YouTube', type: 'Trailer', key: 'old', iso_639_1: 'en', official: false, published_at: '2010-01-01' },
      { site: 'YouTube', type: 'Trailer', key: 'main', iso_639_1: 'en', official: true, name: 'Official Trailer', published_at: '2011-01-01' },
    ]
    const noLanguage: TmdbVideo[] = [{ site: 'YouTube', type: 'Featurette', key: 'bts' }]
    const separate = pickEnglishTrailer(english)
    const draft = draftFromDetails(603, { id: 603, title: 'Matrix', videos: { results: [...noLanguage, ...english] } }, 'refresh')
    expect(draft.trailer_url).toBe(separate)
    expect(draft.trailer_url).toBe('https://www.youtube.com/watch?v=main')
  })

  it('en refresco deja los title_* en null (el refresco conserva los guardados)', () => {
    const draft = draftFromDetails(1, { original_title: 'Heat', original_language: 'en', title: 'Heat' }, 'refresh')
    expect([draft.title_es, draft.title_pt, draft.title_en]).toEqual([null, null, null])
  })

  it('títulos sin llamadas extra: inglés cae al original si la película es inglesa; portugués queda null', () => {
    expect(localizedTitles([], 'Calor', 'Heat', 'en')).toEqual({ es: 'Calor', pt: null, en: 'Heat' })
    expect(localizedTitles([], 'Amélie', 'Le Fabuleux Destin', 'fr')).toEqual({ es: 'Amélie', pt: null, en: null })
    expect(
      localizedTitles(
        [
          { iso_639_1: 'pt', iso_3166_1: 'BR', data: { title: 'O Fabuloso' } },
          { iso_639_1: 'en', iso_3166_1: 'US', data: { title: 'Amélie' } },
        ],
        undefined,
        'Le Fabuleux Destin',
        'fr',
      ),
    ).toEqual({ es: null, pt: 'O Fabuloso', en: 'Amélie' })
  })
})

const offer = (provider: string, type: AvailabilityDraft['type'] = 'subscription', country = 'PT'): AvailabilityDraft => ({
  provider,
  provider_name: provider,
  type,
  price_eur: null,
  url: null,
  country,
})

describe('diff de disponibilidad', () => {
  it('arrived = está y no estaba; left = estaba y ya no; lo que sigue no genera aviso', () => {
    const diff = diffAvailability(
      'm1',
      [offer('netflix'), offer('prime'), offer('appletv_store', 'rent')],
      [offer('netflix'), offer('disney_plus'), offer('appletv_store', 'buy')],
      ['PT'],
    )
    expect(diff.changes).toEqual([
      { movie_id: 'm1', country: 'PT', provider: 'disney_plus', type: 'subscription', change: 'arrived' },
      { movie_id: 'm1', country: 'PT', provider: 'appletv_store', type: 'buy', change: 'arrived' },
      { movie_id: 'm1', country: 'PT', provider: 'prime', type: 'subscription', change: 'left' },
      { movie_id: 'm1', country: 'PT', provider: 'appletv_store', type: 'rent', change: 'left' },
    ])
    expect(diff.gone).toEqual([
      { provider: 'prime', type: 'subscription', country: 'PT' },
      { provider: 'appletv_store', type: 'rent', country: 'PT' },
    ])
    expect(diff.upsert.map((row) => row.provider)).toEqual(['netflix', 'disney_plus', 'appletv_store'])
  })

  it('solo mira los países sincronizados y quita duplicados (un upsert no admite dos veces la misma clave)', () => {
    const diff = diffAvailability('m1', [offer('hbo', 'subscription', 'ES')], [offer('netflix'), offer('netflix'), offer('max', 'subscription', 'FR')], ['pt'])
    expect(diff.upsert).toHaveLength(1)
    expect(diff.gone).toEqual([])
    expect(diff.changes.map((c) => c.change)).toEqual(['arrived'])
  })

  it('el DELETE selecciona exactamente las ofertas que se fueron', () => {
    expect(offerFilter([{ movie_id: 'm1', provider: 'prime', type: 'subscription', country: 'PT' }])).toBe(
      '(and(movie_id.eq.m1,provider.eq."prime",type.eq."subscription",country.eq.PT))',
    )
  })

  it('lee el total de Content-Range', () => {
    expect(parseContentRangeTotal('0-14/128')).toBe(128)
    expect(parseContentRangeTotal('*/0')).toBe(0)
    expect(parseContentRangeTotal('0-14/*')).toBeNull()
    expect(parseContentRangeTotal(null)).toBeNull()
  })
})

describe('parseRefreshBody', () => {
  it('refresco: older_than_days y limit (15 por defecto)', () => {
    expect(parseRefreshBody({})).toEqual({ mode: 'refresh', days: 7, limit: 15 })
    expect(parseRefreshBody(null)).toEqual({ mode: 'refresh', days: 7, limit: 15 })
    expect(parseRefreshBody({ older_than_days: 30, limit: 5 })).toEqual({ mode: 'refresh', days: 30, limit: 5 })
    expect('error' in parseRefreshBody({ limit: 0 })).toBe(true)
    expect('error' in parseRefreshBody({ limit: 200 })).toBe(true)
    expect('error' in parseRefreshBody({ older_than_days: 181 })).toBe(true)
  })

  it('relleno: fill country_metascore, limit 18 por defecto y cursor after', () => {
    expect(parseRefreshBody({ fill: 'country_metascore' })).toEqual({ mode: 'fill', fill: 'country_metascore', limit: 18, after: null })
    const after = '00000000-0000-4000-8000-000000000001'
    expect(parseRefreshBody({ fill: 'country_metascore', limit: 10, after })).toEqual({ mode: 'fill', fill: 'country_metascore', limit: 10, after })
    expect('error' in parseRefreshBody({ fill: 'otro' })).toBe(true)
    expect('error' in parseRefreshBody({ fill: 'country_metascore', after: "x' or 1=1" })).toBe(true)
  })
})
