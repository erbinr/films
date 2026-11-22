export const RT_PAGE_HEADERS: Record<string, string> = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
  'Accept-Language': 'en-US,en;q=0.9',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
}

export const WIKIDATA_UA = 'FilmsCinema/0.6.7 (https://films.erbinr.com)'

export function parseRtTomatometer(html: string): number | null {
  for (const block of jsonLdBlocks(html)) {
    const value = tomatometerFromJson(block)
    if (value != null) return value
  }
  const percent = html.match(/"criticsScore":\{[^{}]*"scorePercent":"(\d{1,3})%"/)
  if (percent) return clampRt(Number(percent[1]))
  return null
}

export function parseWikidataRtSlug(body: {
  results?: { bindings?: { rt?: { value?: string } }[] }
}): string | null {
  const raw = body.results?.bindings?.[0]?.rt?.value
  if (typeof raw !== 'string') return null
  return normalizeRtSlug(raw)
}

export function normalizeRtSlug(value: string): string | null {
  const trimmed = value.trim().replace(/^https?:\/\/(?:www\.)?rottentomatoes\.com\//, '')
  return /^(m|tv)\/[a-z0-9_]+$/.test(trimmed) ? trimmed : null
}

function jsonLdBlocks(text: string): unknown[] {
  const blocks: unknown[] = []
  const pattern = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/gi
  for (const match of text.matchAll(pattern)) {
    try {
      blocks.push(JSON.parse(match[1] ?? ''))
    } catch {
      // ignore malformed JSON-LD
    }
  }
  return blocks
}

function tomatometerFromJson(value: unknown): number | null {
  if (!value || typeof value !== 'object') return null
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = tomatometerFromJson(item)
      if (found != null) return found
    }
    return null
  }
  const record = value as { aggregateRating?: unknown; name?: unknown; ratingValue?: unknown }
  if (record.aggregateRating) {
    const found = tomatometerFromJson(record.aggregateRating)
    if (found != null) return found
  }
  if (record.name === 'Tomatometer' || record.name === 'Rotten Tomatoes') {
    return clampRt(Number(record.ratingValue))
  }
  return null
}

function clampRt(value: number): number | null {
  return Number.isInteger(value) && value >= 0 && value <= 100 ? value : null
}
