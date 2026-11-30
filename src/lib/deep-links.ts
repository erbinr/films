import type { Availability } from '@/lib/types'

export type WatchLink = {
  href: string
  label: string
  external: boolean
}

const SEARCH: Record<string, (title: string) => string> = {
  netflix: (title) => `https://www.netflix.com/search?q=${encodeURIComponent(title)}`,
  prime: (title) => `https://www.primevideo.com/search?phrase=${encodeURIComponent(title)}`,
  appletv_plus: (title) => `https://tv.apple.com/search?term=${encodeURIComponent(title)}`,
  appletv_store: (title) => `https://tv.apple.com/search?term=${encodeURIComponent(title)}`,
}

export function nativeWatchUrl(row: Availability, title: string): string {
  const fromOffer = nativeFromOfferUrl(row.provider, row.url)
  if (fromOffer) return fromOffer
  const search = SEARCH[row.provider]
  if (search) return search(title)
  if (row.url) return row.url
  return `https://www.google.com/search?q=${encodeURIComponent(`${title} ${row.provider}`)}`
}

export function nativeFromOfferUrl(provider: string, url: string | null): string | null {
  if (!url) return null
  try {
    const parsed = new URL(url)
    const host = parsed.hostname.replace(/^www\./, '')
    if (provider === 'netflix' || host.includes('netflix.com')) {
      const titleMatch = parsed.pathname.match(/\/(title|watch)\/(\d+)/)
      if (titleMatch?.[2]) return `https://www.netflix.com/title/${titleMatch[2]}`
    }
    if (provider === 'prime' || host.includes('primevideo.com') || host.includes('amazon.')) {
      if (host.includes('primevideo.com') && parsed.pathname.length > 1) return url
      const gti = parsed.searchParams.get('gti')
      if (gti) return `https://www.primevideo.com/detail?gti=${encodeURIComponent(gti)}`
    }
    if (
      provider.startsWith('appletv') ||
      host === 'tv.apple.com' ||
      host.includes('apple.com')
    ) {
      if (host === 'tv.apple.com' && !parsed.pathname.startsWith('/search')) return url
    }
    if (host.includes('justwatch.com')) return url
  } catch {
    return null
  }
  return null
}

export function watchLinks(availability: Availability[], title: string): WatchLink[] {
  return availability.map((row) => ({
    href: nativeWatchUrl(row, title),
    label: row.provider,
    external: true,
  }))
}
