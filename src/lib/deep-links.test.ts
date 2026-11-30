import { describe, expect, it } from 'vitest'
import { nativeFromOfferUrl, nativeWatchUrl } from '@/lib/deep-links'
import type { Availability } from '@/lib/types'

const row = (patch: Partial<Availability>): Availability => ({
  id: '1',
  movie_id: 'm',
  provider: 'netflix',
  type: 'subscription',
  price_eur: null,
  url: null,
  country: 'PT',
  checked_at: '',
  ...patch,
})

describe('nativeFromOfferUrl', () => {
  it('saca el título de Netflix y deja las URLs nativas de Apple y Prime', () => {
    expect(nativeFromOfferUrl('netflix', 'https://www.netflix.com/watch/80192026')).toBe(
      'https://www.netflix.com/title/80192026',
    )
    expect(nativeFromOfferUrl('appletv_plus', 'https://tv.apple.com/pt/movie/foo/umc.cmc.123')).toBe(
      'https://tv.apple.com/pt/movie/foo/umc.cmc.123',
    )
    expect(nativeFromOfferUrl('prime', 'https://www.primevideo.com/detail?gti=amzn1.dv.gti.abc')).toBe(
      'https://www.primevideo.com/detail?gti=amzn1.dv.gti.abc',
    )
  })
})

describe('nativeWatchUrl', () => {
  it('cae a la búsqueda del proveedor si solo hay un enlace de TMDB', () => {
    expect(nativeWatchUrl(row({ provider: 'netflix', url: 'https://www.themoviedb.org/movie/1/watch' }), 'Dune')).toBe(
      'https://www.netflix.com/search?q=Dune',
    )
    expect(nativeWatchUrl(row({ provider: 'prime', url: 'https://www.themoviedb.org/movie/1/watch' }), 'F1')).toBe(
      'https://www.primevideo.com/search?phrase=F1',
    )
    expect(nativeWatchUrl(row({ provider: 'appletv_store', url: null }), 'Flow')).toBe(
      'https://tv.apple.com/search?term=Flow',
    )
  })
})
