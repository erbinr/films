import { describe, expect, it } from 'vitest'
import { posterSrc, posterSrcSet, tmdbSized } from '@/lib/posters'

const url = 'https://image.tmdb.org/t/p/w780/abc.jpg'

describe('tmdbSized', () => {
  it('cambia el ancho de un cartel de TMDB y deja otras URLs', () => {
    expect(tmdbSized(url, 'w185')).toBe('https://image.tmdb.org/t/p/w185/abc.jpg')
    expect(tmdbSized('https://example.com/p.jpg', 'w185')).toBe('https://example.com/p.jpg')
  })
})

describe('posterSrc', () => {
  it('usa w342 en tarjeta y w1280 en el hero, con srcset 1x/2x', () => {
    expect(posterSrc(url, 'card')).toBe('https://image.tmdb.org/t/p/w342/abc.jpg')
    expect(posterSrc(url, 'hero')).toBe('https://image.tmdb.org/t/p/w1280/abc.jpg')
    expect(posterSrcSet(url, 'card')).toBe(
      'https://image.tmdb.org/t/p/w185/abc.jpg 1x, https://image.tmdb.org/t/p/w342/abc.jpg 2x',
    )
  })
})
