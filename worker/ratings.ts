import { omdbLookups, parseOmdbBody, type OmdbScores } from './omdb'

export async function fetchOmdbScores(
  apiKey: string | undefined,
  movie: { imdb_id: string | null; title: string; original_title: string | null; year: number | null },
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
      const response = await fetch(url)
      if (!response.ok) continue
      const body = (await response.json()) as Parameters<typeof parseOmdbBody>[0]
      last = parseOmdbBody(body)
      if (last.imdb != null || last.rt != null) return last
    } catch {
      // siguiente lookup
    }
  }
  return last
}
