export const FORUM_MADEIRA = {
  theaterId: 'd895b009-af87-4393-b9e7-c334e231a903',
  name: 'Cinemas NOS Forum Madeira',
  slug: 'cinemas-nos-forum-madeira',
  cinemaQuery: 'ForumMadeira',
  city: 'Funchal',
  sourceUrl: 'https://www.cinemas.nos.pt/filmes?theater=cinemas-nos-forum-madeira',
}

const NOS_ORIGIN = 'https://www.cinemas.nos.pt'

export type NosSession = {
  date: string
  time: string
  version: string | null
  format: string | null
  room: string | null
}

export type NosListing = {
  nosId: string
  aggregateId: string
  title: string
  originalTitle: string | null
  detailPath: string
  posterUrl: string | null
  genre: string | null
  year: number | null
  synopsis: string | null
}

export function theaterMoviesUrl(theaterId: string): string {
  return `${NOS_ORIGIN}/graphql/execute.json/cinemas/getMoviesbyTheaterID;theaterID=${encodeURIComponent(theaterId)}`
}

export function sessionsUrl(aggregateId: string): string {
  return `${NOS_ORIGIN}/bin/cinemas/render/getMovieSessions.getMovieSessionsAggregator.json?aggregateMovieId=${encodeURIComponent(aggregateId)}`
}

export function filmPageUrl(detailPath: string): string {
  const path = detailPath.startsWith('http') ? detailPath : `${NOS_ORIGIN}${detailPath.startsWith('/') ? '' : '/'}${detailPath}`
  const url = new URL(path)
  url.searchParams.set('cinema', FORUM_MADEIRA.cinemaQuery)
  return url.toString()
}

export function listingsFromGraphql(payload: unknown): NosListing[] {
  const movies = readMovies(payload)
  const listings: NosListing[] = []
  for (const movie of movies) {
    const aggregateId = text(movie.aggregateformatnumber)
    const nosId = text(movie.uuid)
    const title = text(movie.title)
    const detailPath = text(movie.detailurl)
    if (!aggregateId || !nosId || !title || !detailPath) continue
    listings.push({
      nosId,
      aggregateId,
      title: title.trim(),
      originalTitle: text(movie.originaltitle)?.trim() ?? null,
      detailPath,
      posterUrl: posterUrl(movie.portraitimages),
      genre: text(movie.genre),
      year: yearFrom(text(movie.releasedate)),
      synopsis: synopsisText(movie.synopsis),
    })
  }
  return listings
}

export function sessionsForTheater(payload: unknown, theaterId: string): NosSession[] {
  if (!payload || typeof payload !== 'object') return []
  const days = (payload as { days?: unknown }).days
  if (!Array.isArray(days)) return []
  const sessions: NosSession[] = []
  const seen = new Set<string>()
  for (const day of days) {
    if (!day || typeof day !== 'object') continue
    const theaters = (day as { theaters?: unknown }).theaters
    if (!Array.isArray(theaters)) continue
    for (const theater of theaters) {
      if (!theater || typeof theater !== 'object') continue
      if ((theater as { theaterId?: unknown }).theaterId !== theaterId) continue
      const rows = (theater as { sessions?: unknown }).sessions
      if (!Array.isArray(rows)) continue
      for (const row of rows) {
        const session = readSession(row)
        if (!session) continue
        const key = `${session.date}|${session.time}|${session.version ?? ''}|${session.format ?? ''}|${session.room ?? ''}`
        if (seen.has(key)) continue
        seen.add(key)
        sessions.push(session)
      }
    }
  }
  return sessions.sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`))
}

export function matchTitle(listing: Pick<NosListing, 'title' | 'originalTitle'>): string {
  const original = stripVersion(listing.originalTitle ?? '')
  const local = stripVersion(listing.title)
  return original || local
}

function stripVersion(value: string): string {
  return value.replace(/\s+\((?:VO|VP|Dob)\)\s*$/i, '').trim()
}

function readMovies(payload: unknown): Record<string, unknown>[] {
  if (!payload || typeof payload !== 'object') return []
  const data = (payload as { data?: unknown }).data
  if (!data || typeof data !== 'object') return []
  const list = (data as { theaterList?: unknown }).theaterList
  if (!list || typeof list !== 'object') return []
  const items = (list as { items?: unknown }).items
  if (!Array.isArray(items) || !items[0] || typeof items[0] !== 'object') return []
  const movies = (items[0] as { movies?: unknown }).movies
  if (!Array.isArray(movies)) return []
  return movies.filter((movie): movie is Record<string, unknown> => Boolean(movie) && typeof movie === 'object')
}

function readSession(value: unknown): NosSession | null {
  if (!value || typeof value !== 'object') return null
  const row = value as Record<string, unknown>
  const date = dateFrom(text(row.operationalDate))
  const time = text(row.time)
  if (!date || !time || !/^\d{2}:\d{2}$/.test(time)) return null
  return {
    date,
    time,
    version: label(text(row.version)),
    format: label(text(row.format))?.toUpperCase() ?? null,
    room: text(row.description),
  }
}

function posterUrl(value: unknown): string | null {
  if (!value || typeof value !== 'object') return null
  const path = text((value as { path?: unknown }).path)
  if (!path) return null
  if (path.startsWith('//')) return `https:${path}`
  if (path.startsWith('http')) return path
  return null
}

function yearFrom(value: string | null): number | null {
  if (!value || value.length < 4) return null
  const year = Number(value.slice(0, 4))
  return Number.isInteger(year) && year >= 1888 && year <= 2100 ? year : null
}

function dateFrom(value: string | null): string | null {
  if (!value) return null
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(value)
  return match ? match[1] : null
}

function label(value: string | null): string | null {
  if (!value) return null
  if (/^(none|null|n\/a)$/i.test(value)) return null
  return value
}

function synopsisText(value: unknown): string | null {
  if (typeof value === 'string') return text(value)
  if (!value || typeof value !== 'object') return null
  const row = value as { plaintext?: unknown; html?: unknown }
  return text(row.plaintext) ?? text(typeof row.html === 'string' ? row.html.replace(/<[^>]+>/g, ' ') : null)
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}
