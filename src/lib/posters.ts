const TMDB_FILE = /^https:\/\/image\.tmdb\.org\/t\/p\/w\d+\//

export type PosterSize = 'card' | 'hero' | 'thumb'

const SIZES: Record<PosterSize, { small: string; large: string }> = {
  thumb: { small: 'w92', large: 'w185' },
  card: { small: 'w185', large: 'w342' },
  hero: { small: 'w780', large: 'w1280' },
}

export function tmdbSized(url: string | null | undefined, width: string): string | null {
  if (!url) return null
  if (!TMDB_FILE.test(url)) return url
  return url.replace(/\/t\/p\/w\d+\//, `/t/p/${width}/`)
}

export function posterSrc(url: string | null | undefined, size: PosterSize = 'card'): string | null {
  return tmdbSized(url, SIZES[size].large)
}

export function posterSrcSet(url: string | null | undefined, size: PosterSize = 'card'): string | undefined {
  if (!url || !TMDB_FILE.test(url)) return undefined
  const { small, large } = SIZES[size]
  return `${tmdbSized(url, small)} 1x, ${tmdbSized(url, large)} 2x`
}

export function posterSizes(size: PosterSize): string {
  if (size === 'hero') return '100vw'
  if (size === 'thumb') return '7rem'
  return '(max-width: 640px) 46vw, (max-width: 1024px) 30vw, 18vw'
}
