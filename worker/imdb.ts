export const IMDB_PAGE_HEADERS: Record<string, string> = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
  'Accept-Language': 'en-US,en;q=0.9',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
}

export function isImdbId(value: unknown): value is string {
  return typeof value === 'string' && /^tt\d{7,}$/.test(value)
}

export function parseImdbRating(text: string): number | null {
  for (const block of jsonLdBlocks(text)) {
    const value = ratingFromJson(block)
    if (value != null) return value
  }
  return parseImdbRatingText(text)
}

export function parseImdbRatingText(text: string): number | null {
  const head = text.slice(0, 4000)
  const fromStar = head.match(/⭐\s*(\d(?:\.\d)?)\b/)
  if (fromStar) return clampImdb(Number(fromStar[1]))
  const fromSlash = head.match(/(\d(?:\.\d)?)\/10\b/)
  if (fromSlash) return clampImdb(Number(fromSlash[1]))
  return null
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

function ratingFromJson(value: unknown): number | null {
  if (!value || typeof value !== 'object') return null
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = ratingFromJson(item)
      if (found != null) return found
    }
    return null
  }
  const record = value as { aggregateRating?: unknown; ratingValue?: unknown; bestRating?: unknown }
  if (record.aggregateRating) {
    const found = ratingFromJson(record.aggregateRating)
    if (found != null) return found
  }
  return clampImdb(Number(record.ratingValue), Number(record.bestRating))
}

function clampImdb(value: number, best = 10): number | null {
  if (!Number.isFinite(value)) return null
  const scale = Number.isFinite(best) && best > 0 ? best : 10
  const score = scale === 10 ? value : (value / scale) * 10
  if (score < 0 || score > 10) return null
  return Math.round(score * 10) / 10
}

export type ImdbDatasetRow = {
  imdbId?: string
  rating?: number | null
  votes?: number | null
}

export function parseImdbDatasetRatings(body: unknown): Map<string, number> {
  const rows = Array.isArray(body) ? body : []
  const scores = new Map<string, number>()
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue
    const record = row as ImdbDatasetRow
    if (!isImdbId(record.imdbId) || record.rating == null) continue
    const rating = clampImdb(Number(record.rating))
    if (rating != null) scores.set(record.imdbId, rating)
  }
  return scores
}
