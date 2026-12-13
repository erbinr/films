import { BudgetExhaustedError, countedFetch, RateLimitedError, type Meter } from './budget'
import { omdbLookups, parseOmdbBody, type OmdbScores } from './omdb'

/**
 * Notas de OMDb. Con imdb_id es una sola llamada; sin él, prueba por título.
 * Con `meter`, cada llamada cuenta contra el presupuesto: si se acaba, se devuelve lo que haya;
 * si OMDb limita (429/5xx tras el reintento), se propaga para cortar la pasada.
 */
export async function fetchOmdbScores(
  apiKey: string | undefined,
  movie: { imdb_id: string | null; title: string; original_title: string | null; year: number | null },
  meter?: Meter,
): Promise<OmdbScores> {
  if (!apiKey) return { imdb: null, rt: null, metascore: null, imdb_id: movie.imdb_id }
  let last: OmdbScores = { imdb: null, rt: null, metascore: null, imdb_id: movie.imdb_id }
  for (const lookup of omdbLookups(movie)) {
    const url = new URL('https://www.omdbapi.com/')
    url.searchParams.set('apikey', apiKey)
    if ('imdbId' in lookup) url.searchParams.set('i', lookup.imdbId)
    else {
      url.searchParams.set('t', lookup.title)
      if (lookup.year) url.searchParams.set('y', String(lookup.year))
    }
    try {
      const response = await countedFetch(meter, url)
      if (!response.ok) continue
      const body = (await response.json()) as Parameters<typeof parseOmdbBody>[0]
      last = parseOmdbBody(body)
      if (last.imdb != null || last.rt != null) return last
    } catch (error) {
      if (error instanceof RateLimitedError) throw error
      if (error instanceof BudgetExhaustedError) return last
      // siguiente lookup
    }
  }
  return last
}
