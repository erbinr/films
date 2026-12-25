export const TMDB_API = 'https://api.themoviedb.org/3'
export const TMDB_IMAGE = 'https://image.tmdb.org/t/p'
export const MAX_CONCURRENCY = 3
export const MAX_REFRESH_DAYS = 180
export const DEFAULT_REFRESH_DAYS = 7
export const MAX_MOVIES_PER_INGEST = 40

export type TmdbSearchMovie = {
  id: number
  title?: string
  original_title?: string
  release_date?: string
}

export type TmdbTranslation = {
  iso_639_1?: string
  iso_3166_1?: string
  data?: { title?: string }
}

export type TmdbVideo = {
  site?: string
  type?: string
  key?: string
  name?: string
  official?: boolean
  published_at?: string
  iso_639_1?: string
}

export type TmdbProvider = {
  provider_id: number
  provider_name: string
}

export type TmdbRegion = {
  link?: string
  flatrate?: TmdbProvider[]
  rent?: TmdbProvider[]
  buy?: TmdbProvider[]
}

export type AvailabilityType = 'subscription' | 'rent' | 'buy'

export type AvailabilityDraft = {
  provider: string
  provider_name: string
  type: AvailabilityType
  price_eur: null
  url: string | null
  country: string
}

const PROVIDER_BY_ID: Record<number, string> = {
  8: 'netflix',
  9: 'prime',
  119: 'prime',
  2: 'appletv_store',
  350: 'appletv_plus',
}

export function slugifyProviderName(providerName: string): string {
  const slug = providerName
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 41)
  return slug || 'provider'
}

export function mapProvider(providerId: number, providerName: string): string {
  const known = PROVIDER_BY_ID[providerId]
  if (known) return known
  const name = providerName.trim().toLowerCase()
  if (name.includes('netflix')) return 'netflix'
  if (name.includes('apple tv+') || name.includes('apple tv plus')) return 'appletv_plus'
  if (name === 'apple tv' || name.includes('itunes')) return 'appletv_store'
  if (name.includes('prime video') || name.includes('amazon prime')) return 'prime'
  return slugifyProviderName(providerName)
}

export function mapWatchRegion(region: TmdbRegion | undefined, country = 'PT'): AvailabilityDraft[] {
  if (!region) return []
  const url = region.link && region.link.startsWith('https://') ? region.link : null
  const groups: Array<[TmdbProvider[] | undefined, AvailabilityType]> = [
    [region.flatrate, 'subscription'],
    [region.rent, 'rent'],
    [region.buy, 'buy'],
  ]
  const seen = new Set<string>()
  const rows: AvailabilityDraft[] = []
  const code = country.trim().toUpperCase()
  for (const [providers, type] of groups) {
    for (const provider of providers ?? []) {
      const slug = mapProvider(provider.provider_id, provider.provider_name)
      const key = `${slug}:${type}`
      if (seen.has(key)) continue
      seen.add(key)
      rows.push({
        provider: slug,
        provider_name: provider.provider_name.trim() || slug,
        type,
        price_eur: null,
        url,
        country: code,
      })
    }
  }
  return rows
}

export function mapAllWatchRegions(results: Record<string, TmdbRegion> | undefined, countries?: string[]): AvailabilityDraft[] {
  if (!results) return []
  const codes = countries && countries.length > 0 ? countries : Object.keys(results)
  const rows: AvailabilityDraft[] = []
  for (const code of codes) {
    const region = results[code]
    if (!region) continue
    rows.push(...mapWatchRegion(region, code))
  }
  return rows
}

export function normalizeTitle(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

function titleScore(wanted: string, candidate: string): number {
  if (!candidate) return 0
  if (wanted === candidate) return 100
  if (wanted.includes(candidate) || candidate.includes(wanted)) return 70
  const left = new Set(wanted.split(' ').filter(Boolean))
  const right = candidate.split(' ').filter(Boolean)
  if (left.size === 0 || right.length === 0) return 0
  const hits = right.filter((token) => left.has(token)).length
  return Math.round((hits / Math.max(left.size, right.length)) * 60)
}

export function releaseYear(releaseDate: string | undefined): number | null {
  if (!releaseDate || releaseDate.length < 4) return null
  const year = Number(releaseDate.slice(0, 4))
  return Number.isInteger(year) ? year : null
}

export function pickSearchHit(
  results: TmdbSearchMovie[],
  title: string,
  year?: number,
): TmdbSearchMovie | null {
  const wanted = normalizeTitle(title)
  let best: { score: number; item: TmdbSearchMovie } | null = null
  for (const item of results) {
    const names = [item.title, item.original_title].filter((name): name is string => Boolean(name))
    const nameScore = names.reduce((max, name) => Math.max(max, titleScore(wanted, normalizeTitle(name))), 0)
    const itemYear = releaseYear(item.release_date)
    let score = nameScore
    if (year != null && itemYear === year) score += 50
    else if (year != null && itemYear != null && Math.abs(itemYear - year) === 1) score += 15
    else if (year != null && itemYear != null) score -= 25
    if (!best || score > best.score) best = { score, item }
  }
  if (!best || best.score < 60) return null
  return best.item
}

/**
 * La película del cartel entre los resultados de TMDB. Con el mismo título, la más reciente que ya se haya estrenado
 * o esté a punto («Viana» de 2026 antes que la de 2016). Sin título igual, manda el parecido, a favor de este año.
 */
export function pickBillHit(results: TmdbSearchMovie[], title: string, today: string): TmdbSearchMovie | null {
  const wanted = normalizeTitle(title)
  const soon = new Date(Date.parse(today) + 60 * 86_400_000).toISOString().slice(0, 10)
  const exact = results
    .filter((item) => [item.title, item.original_title].some((name) => name && normalizeTitle(name) === wanted))
    .filter((item) => item.release_date && item.release_date <= soon)
    .sort((a, b) => (b.release_date ?? '').localeCompare(a.release_date ?? ''))
  return exact[0] ?? pickSearchHit(results, title, Number(today.slice(0, 4)))
}

export function pickEnglishTrailer(videos: TmdbVideo[]): string | null {
  const trailers = videos.filter(
    (video) =>
      video.site === 'YouTube' &&
      video.type === 'Trailer' &&
      Boolean(video.key) &&
      (video.iso_639_1 == null || video.iso_639_1 === '' || video.iso_639_1 === 'en'),
  )
  if (trailers.length === 0) return null
  const ranked = [...trailers].sort((a, b) => trailerScore(b) - trailerScore(a))
  const key = ranked[0]?.key
  return key ? `https://www.youtube.com/watch?v=${key}` : null
}

function trailerScore(video: TmdbVideo): number {
  const name = video.name ?? ''
  let score = 0
  if (video.official) score += 50
  if (/official trailer/i.test(name) && !/teaser/i.test(name)) score += 30
  if (/teaser/i.test(name)) score -= 20
  if (video.published_at) {
    const time = Date.parse(video.published_at)
    if (Number.isFinite(time)) score += time / 1e13
  }
  return score
}

export function translationTitle(
  translations: TmdbTranslation[],
  language: string,
  countries: string[],
): string | null {
  for (const country of countries) {
    const match = translations.find(
      (item) => item.iso_639_1 === language && item.iso_3166_1 === country && item.data?.title?.trim(),
    )
    if (match?.data?.title) return match.data.title.trim()
  }
  const any = translations.find((item) => item.iso_639_1 === language && item.data?.title?.trim())
  return any?.data?.title?.trim() || null
}

export function imageUrl(path: string | null | undefined, size: 'w185' | 'w342' | 'w780' | 'w1280'): string | null {
  if (!path) return null
  return `${TMDB_IMAGE}/${size}${path}`
}

export const MAIN_CAST_LIMIT = 6

export type TmdbCastCredit = {
  id?: number
  name?: string
  character?: string
  profile_path?: string | null
  order?: number
}

export type MainCastMember = {
  tmdb_id: number
  name: string
  character: string | null
  profile_url: string | null
  order: number
}

export function pickMainCast(credits: readonly TmdbCastCredit[] | undefined, limit = MAIN_CAST_LIMIT): MainCastMember[] {
  return [...(credits ?? [])]
    .filter((person) => person.name?.trim())
    .sort((a, b) => (a.order ?? 9999) - (b.order ?? 9999))
    .slice(0, limit)
    .map((person, index) => ({
      tmdb_id: typeof person.id === 'number' ? person.id : 0,
      name: (person.name ?? '').trim(),
      character: person.character?.trim() ? person.character.trim() : null,
      profile_url: imageUrl(person.profile_path, 'w185'),
      order: typeof person.order === 'number' ? person.order : index,
    }))
}

export type SuggestionPlan = {
  movie_id: string
  position: number
  reason: string | null
  exists: boolean
}

export function planSuggestions(
  existing: { movie_id: string; position: number }[],
  incoming: { movie_id: string; reason: string }[],
): SuggestionPlan[] {
  const incomingIds = new Set(incoming.map((item) => item.movie_id))
  const rest = existing
    .filter((item) => !incomingIds.has(item.movie_id))
    .sort((a, b) => a.position - b.position)
  const existingIds = new Set(existing.map((item) => item.movie_id))
  return [
    ...incoming.map((item, index) => ({
      movie_id: item.movie_id,
      position: index + 1,
      reason: item.reason,
      exists: existingIds.has(item.movie_id),
    })),
    ...rest.map((item, index) => ({
      movie_id: item.movie_id,
      position: incoming.length + index + 1,
      reason: null,
      exists: true,
    })),
  ]
}

export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  )
}

export type IngestMovieInput = {
  title?: string
  year?: number
  tmdb_id?: number
  imdb_id?: string
  suggestion_date?: string
  reason?: string
  imdb_rating?: number
  rt_score?: number
}

export type IngestBody = {
  movies: IngestMovieInput[]
  mark_as_suggestion_for?: string
}

export function parseIngestBody(value: unknown): { body: IngestBody } | { error: string } {
  if (!value || typeof value !== 'object') return { error: 'El cuerpo tiene que ser un objeto JSON.' }
  const record = value as Record<string, unknown>
  if (!Array.isArray(record.movies)) return { error: 'Falta movies, un array.' }
  if (record.movies.length === 0) return { error: 'movies está vacío.' }
  if (record.movies.length > MAX_MOVIES_PER_INGEST) {
    return { error: `Como máximo ${MAX_MOVIES_PER_INGEST} películas por llamada.` }
  }
  let mark: string | undefined
  if (record.mark_as_suggestion_for != null) {
    if (typeof record.mark_as_suggestion_for !== 'string' || !isIsoDate(record.mark_as_suggestion_for)) {
      return { error: 'mark_as_suggestion_for tiene que ser una fecha YYYY-MM-DD.' }
    }
    mark = record.mark_as_suggestion_for
  }
  const movies: IngestMovieInput[] = []
  for (const [index, item] of record.movies.entries()) {
    const parsed = parseMovie(item, index)
    if ('error' in parsed) return parsed
    movies.push(parsed.movie)
  }
  return { body: { movies, mark_as_suggestion_for: mark } }
}

function parseMovie(value: unknown, index: number): { movie: IngestMovieInput } | { error: string } {
  if (!value || typeof value !== 'object') return { error: `movies[${index}] no es un objeto.` }
  const item = value as Record<string, unknown>
  const movie: IngestMovieInput = {}
  if (item.title != null) {
    if (typeof item.title !== 'string' || item.title.trim().length === 0) {
      return { error: `movies[${index}].title está vacío.` }
    }
    movie.title = item.title.trim()
  }
  if (item.year != null) {
    if (typeof item.year !== 'number' || !Number.isInteger(item.year) || item.year < 1888 || item.year > 2100) {
      return { error: `movies[${index}].year no es un año válido.` }
    }
    movie.year = item.year
  }
  if (item.tmdb_id != null) {
    if (typeof item.tmdb_id !== 'number' || !Number.isInteger(item.tmdb_id) || item.tmdb_id <= 0) {
      return { error: `movies[${index}].tmdb_id no es un entero positivo.` }
    }
    movie.tmdb_id = item.tmdb_id
  }
  if (item.imdb_id != null) {
    if (typeof item.imdb_id !== 'string' || !/^tt[0-9]{7,8}$/.test(item.imdb_id)) {
      return { error: `movies[${index}].imdb_id tiene que parecerse a tt1234567.` }
    }
    movie.imdb_id = item.imdb_id
  }
  if (!movie.title && movie.tmdb_id == null && !movie.imdb_id) {
    return { error: `movies[${index}] necesita title, tmdb_id o imdb_id.` }
  }
  if (item.suggestion_date != null) {
    if (typeof item.suggestion_date !== 'string' || !isIsoDate(item.suggestion_date)) {
      return { error: `movies[${index}].suggestion_date tiene que ser YYYY-MM-DD.` }
    }
    movie.suggestion_date = item.suggestion_date
  }
  if (item.reason != null) {
    if (typeof item.reason !== 'string' || item.reason.trim().length === 0 || item.reason.trim().length > 280) {
      return { error: `movies[${index}].reason tiene que tener entre 1 y 280 caracteres.` }
    }
    movie.reason = item.reason.trim()
  }
  if (item.imdb_rating != null) {
    if (typeof item.imdb_rating !== 'number' || item.imdb_rating < 0 || item.imdb_rating > 10) {
      return { error: `movies[${index}].imdb_rating tiene que estar entre 0 y 10.` }
    }
    movie.imdb_rating = item.imdb_rating
  }
  if (item.rt_score != null) {
    if (typeof item.rt_score !== 'number' || !Number.isInteger(item.rt_score) || item.rt_score < 0 || item.rt_score > 100) {
      return { error: `movies[${index}].rt_score tiene que ser un entero entre 0 y 100.` }
    }
    movie.rt_score = item.rt_score
  }
  return { movie }
}

export function parseRefreshDays(value: unknown): { days: number } | { error: string } {
  if (value == null || (typeof value === 'object' && value && Object.keys(value).length === 0)) {
    return { days: DEFAULT_REFRESH_DAYS }
  }
  if (typeof value !== 'object') return { error: 'El cuerpo tiene que ser un objeto JSON.' }
  const days = (value as Record<string, unknown>).older_than_days
  if (days == null) return { days: DEFAULT_REFRESH_DAYS }
  if (typeof days !== 'number' || !Number.isInteger(days) || days < 1 || days > MAX_REFRESH_DAYS) {
    return { error: `older_than_days tiene que ser un entero entre 1 y ${MAX_REFRESH_DAYS}.` }
  }
  return { days }
}

export const DEFAULT_REFRESH_LIMIT = 15
export const DEFAULT_FILL_LIMIT = 18
export const MAX_REFRESH_LIMIT = 40

export type RefreshRequest =
  | { mode: 'refresh'; days: number; limit: number }
  | { mode: 'fill'; fill: 'country_metascore'; limit: number; after: string | null }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Cuerpo de POST /api/admin/refresh: `{older_than_days?, limit?}` o `{fill: 'country_metascore', limit?, after?}`. */
export function parseRefreshBody(value: unknown): RefreshRequest | { error: string } {
  const body = value == null ? {} : value
  if (typeof body !== 'object' || Array.isArray(body)) return { error: 'El cuerpo tiene que ser un objeto JSON.' }
  const record = body as Record<string, unknown>
  const fill = record.fill
  const defaultLimit = fill == null ? DEFAULT_REFRESH_LIMIT : DEFAULT_FILL_LIMIT
  const limit = record.limit ?? defaultLimit
  if (typeof limit !== 'number' || !Number.isInteger(limit) || limit < 1 || limit > MAX_REFRESH_LIMIT) {
    return { error: `limit tiene que ser un entero entre 1 y ${MAX_REFRESH_LIMIT}.` }
  }
  if (fill != null) {
    if (fill !== 'country_metascore') return { error: 'fill solo admite "country_metascore".' }
    const after = record.after ?? null
    if (after !== null && (typeof after !== 'string' || !UUID.test(after))) return { error: 'after tiene que ser un id de película.' }
    return { mode: 'fill', fill, limit, after }
  }
  const days = parseRefreshDays(Object.keys(record).length === 0 ? {} : { older_than_days: record.older_than_days })
  if ('error' in days) return days
  return { mode: 'refresh', days: days.days, limit }
}

export async function mapPool<T, R>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length)
  let cursor = 0
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor
      cursor += 1
      results[index] = await fn(items[index] as T, index)
    }
  })
  await Promise.all(workers)
  return results
}

export type TmdbCountrySource = {
  production_countries?: { iso_3166_1?: string; name?: string }[]
  origin_country?: string[]
}

// País de producción principal: el de origen si TMDB lo da; si no, el primero de producción.
export function pickCountry(details: TmdbCountrySource): { code: string | null; name: string | null } {
  const countries = details.production_countries ?? []
  const origin = (details.origin_country ?? []).find((code) => /^[A-Za-z]{2}$/.test(code))?.toUpperCase()
  const match = (origin ? countries.find((country) => country.iso_3166_1?.toUpperCase() === origin) : undefined) ?? countries[0]
  const code = origin ?? match?.iso_3166_1?.toUpperCase() ?? ''
  if (!/^[A-Z]{2}$/.test(code)) return { code: null, name: null }
  const name = match?.name?.trim()
  return { code, name: name || null }
}
