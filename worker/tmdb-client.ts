import {
  TMDB_API,
  imageUrl,
  mapWatchRegion,
  pickCountry,
  pickEnglishTrailer,
  pickMainCast,
  pickSearchHit,
  releaseYear,
  translationTitle,
  type AvailabilityDraft,
  type MainCastMember,
  type TmdbCastCredit,
  type TmdbCountrySource,
  type TmdbRegion,
  type TmdbSearchMovie,
  type TmdbTranslation,
  type TmdbVideo,
} from './tmdb'

export type MovieDraft = {
  tmdb_id: number
  imdb_id: string | null
  title: string
  original_title: string | null
  original_language: string | null
  title_es: string | null
  title_pt: string | null
  title_en: string | null
  year: number | null
  country_code: string | null
  genres: string[]
  runtime: number | null
  overview: string | null
  poster_url: string | null
  backdrop_url: string | null
  trailer_url: string | null
  tmdb_vote_average: number | null
  director: string | null
  main_cast: MainCastMember[]
  availability: AvailabilityDraft[]
  watch_providers: Record<string, TmdbRegion>
}

type CrewCredit = { job?: string; name?: string }
type DetailsResponse = TmdbCountrySource & {
  id?: number
  title?: string
  original_title?: string
  original_language?: string
  overview?: string
  runtime?: number
  release_date?: string
  poster_path?: string | null
  backdrop_path?: string | null
  vote_average?: number
  genres?: { name?: string }[]
  credits?: { crew?: CrewCredit[]; cast?: TmdbCastCredit[] }
  external_ids?: { imdb_id?: string | null }
  translations?: { translations?: TmdbTranslation[] }
  'watch/providers'?: { results?: Record<string, TmdbRegion> }
}

export class TmdbError extends Error {
  readonly status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

export async function tmdbFetch(path: string, token: string, attempt = 0): Promise<unknown> {
  const response = await fetch(`${TMDB_API}${path}`, {
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
  })
  if ((response.status === 429 || response.status >= 500) && attempt < 5) {
    const retryAfter = Number(response.headers.get('Retry-After'))
    const seconds = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : 2 ** attempt
    await delay(Math.min(seconds, 30) * 1000)
    return tmdbFetch(path, token, attempt + 1)
  }
  if (!response.ok) {
    throw new TmdbError(`TMDB respondió ${response.status} en ${path.split('?')[0]}`, response.status)
  }
  return response.json()
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export async function resolveTmdbId(
  token: string,
  input: { title?: string; year?: number; tmdb_id?: number; imdb_id?: string },
): Promise<number> {
  if (input.tmdb_id != null) return input.tmdb_id
  if (input.imdb_id) {
    const found = (await tmdbFetch(
      `/find/${encodeURIComponent(input.imdb_id)}?external_source=imdb_id`,
      token,
    )) as { movie_results?: { id?: number }[] }
    const id = found.movie_results?.[0]?.id
    if (id) return id
    throw new TmdbError(`TMDB no tiene ${input.imdb_id}.`, 404)
  }
  const params = new URLSearchParams({
    query: input.title ?? '',
    include_adult: 'false',
    language: 'es-ES',
  })
  if (input.year != null) params.set('year', String(input.year))
  const payload = (await tmdbFetch(`/search/movie?${params.toString()}`, token)) as {
    results?: TmdbSearchMovie[]
  }
  const hit = pickSearchHit(payload.results ?? [], input.title ?? '', input.year)
  if (!hit) throw new TmdbError(`TMDB no encontró «${input.title ?? ''}».`, 404)
  return hit.id
}

export async function loadMovieDraft(token: string, tmdbId: number): Promise<MovieDraft> {
  const details = (await tmdbFetch(
    `/movie/${tmdbId}?language=es-ES&append_to_response=credits,external_ids,translations,watch/providers`,
    token,
  )) as DetailsResponse
  const videos = (await tmdbFetch(`/movie/${tmdbId}/videos?language=en-US`, token)) as {
    results?: TmdbVideo[]
  }
  const directors = (details.credits?.crew ?? [])
    .filter((person) => person.job === 'Director' && person.name)
    .map((person) => person.name as string)
  const translations = details.translations?.translations ?? []
  const original = details.original_title?.trim() || details.title?.trim() || `TMDB ${tmdbId}`
  const titles = await localizedTitles(token, tmdbId, translations, details.title)
  const vote = typeof details.vote_average === 'number' ? Math.round(details.vote_average * 10) / 10 : null
  return {
    tmdb_id: tmdbId,
    imdb_id: details.external_ids?.imdb_id ?? null,
    title: original,
    original_title: original,
    original_language: details.original_language?.trim().toLowerCase() || null,
    title_es: titles.es,
    title_pt: titles.pt,
    title_en: titles.en,
    year: releaseYear(details.release_date),
    country_code: pickCountry(details).code,
    genres: (details.genres ?? []).map((genre) => genre.name).filter((name): name is string => Boolean(name)),
    runtime: details.runtime && details.runtime > 0 ? details.runtime : null,
    overview: details.overview?.trim() ? details.overview.trim() : null,
    poster_url: imageUrl(details.poster_path, 'w780'),
    backdrop_url: imageUrl(details.backdrop_path, 'w1280'),
    trailer_url: pickEnglishTrailer(videos.results ?? []),
    tmdb_vote_average: vote,
    director: directors.length > 0 ? directors.join(', ') : null,
    main_cast: pickMainCast(details.credits?.cast),
    watch_providers: details['watch/providers']?.results ?? {},
    availability: mapWatchRegion(details['watch/providers']?.results?.PT, 'PT'),
  }
}

async function localizedTitles(
  token: string,
  tmdbId: number,
  translations: TmdbTranslation[],
  spanishFromRequest: string | undefined,
): Promise<{ es: string | null; pt: string | null; en: string | null }> {
  let es = translationTitle(translations, 'es', ['ES', 'MX']) ?? blankToNull(spanishFromRequest)
  let pt = translationTitle(translations, 'pt', ['PT', 'BR'])
  let en = translationTitle(translations, 'en', ['US', 'GB'])
  if (!es) es = await titleInLanguage(token, tmdbId, 'es-MX')
  if (!pt) pt = (await titleInLanguage(token, tmdbId, 'pt-PT')) ?? (await titleInLanguage(token, tmdbId, 'pt-BR'))
  if (!en) en = await titleInLanguage(token, tmdbId, 'en-US')
  return { es, pt, en }
}

async function titleInLanguage(token: string, tmdbId: number, language: string): Promise<string | null> {
  try {
    const details = (await tmdbFetch(`/movie/${tmdbId}?language=${language}`, token)) as { title?: string }
    return blankToNull(details.title)
  } catch {
    return null
  }
}

function blankToNull(value: string | undefined): string | null {
  const trimmed = value?.trim()
  return trimmed ? trimmed : null
}


export async function loadWatchProviders(token: string, tmdbId: number): Promise<Record<string, TmdbRegion>> {
  const payload = (await tmdbFetch(`/movie/${tmdbId}/watch/providers`, token)) as {
    results?: Record<string, TmdbRegion>
  }
  return payload.results ?? {}
}

export type TmdbSearchResult = {
  tmdb_id: number
  title: string
  original_title: string | null
  year: number | null
  overview: string | null
  poster_url: string | null
  tmdb_vote_average: number | null
  genres: string[]
}

export async function searchTmdbMovies(token: string, query: string): Promise<TmdbSearchResult[]> {
  const params = new URLSearchParams({
    query,
    include_adult: 'false',
    language: 'es-ES',
  })
  const payload = (await tmdbFetch(`/search/movie?${params.toString()}`, token)) as {
    results?: Array<{
      id?: number
      title?: string
      original_title?: string
      release_date?: string
      overview?: string
      poster_path?: string
      vote_average?: number
      genre_ids?: number[]
    }>
  }
  return (payload.results ?? [])
    .filter((hit): hit is typeof hit & { id: number } => typeof hit.id === 'number')
    .slice(0, 12)
    .map((hit) => {
      const vote = typeof hit.vote_average === 'number' ? Math.round(hit.vote_average * 10) / 10 : null
      return {
        tmdb_id: hit.id,
        title: hit.title?.trim() || hit.original_title?.trim() || `TMDB ${hit.id}`,
        original_title: hit.original_title?.trim() || null,
        year: releaseYear(hit.release_date),
        overview: hit.overview?.trim() || null,
        poster_url: imageUrl(hit.poster_path, 'w342'),
        tmdb_vote_average: vote != null && vote > 0 ? vote : null,
        genres: [],
      }
    })
}
