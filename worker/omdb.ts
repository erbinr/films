export type OmdbLookup = { imdbId: string } | { title: string; year: number | null }

export type OmdbScores = {
  imdb: number | null
  rt: number | null
  metascore: number | null
  imdb_id: string | null
}

export function omdbLookups(movie: {
  imdb_id: string | null
  title: string
  original_title: string | null
  year: number | null
}): OmdbLookup[] {
  const lookups: OmdbLookup[] = []
  if (movie.imdb_id) lookups.push({ imdbId: movie.imdb_id })
  else {
    const titles = [movie.title, movie.original_title]
      .map((name) => name?.trim() ?? '')
      .filter(Boolean)
    const seen = new Set<string>()
    for (const title of titles) {
      const key = `${title.toLowerCase()}|${movie.year ?? ''}`
      if (seen.has(key)) continue
      seen.add(key)
      lookups.push({ title, year: movie.year })
    }
  }
  return lookups
}

export function parseOmdbBody(body: {
  Response?: string
  imdbID?: string
  imdbRating?: string
  Metascore?: string
  Ratings?: { Source?: string; Value?: string }[]
}): OmdbScores {
  if (body.Response === 'False') return { imdb: null, rt: null, metascore: null, imdb_id: null }
  const tomatoes = body.Ratings?.find((item) => item.Source === 'Rotten Tomatoes')?.Value
  const rtRaw = tomatoes ? Number(String(tomatoes).replace('%', '')) : NaN
  const imdbScore = body.imdbRating && body.imdbRating !== 'N/A' ? Number(body.imdbRating) : NaN
  const metaRaw = body.Metascore && body.Metascore !== 'N/A' ? Number(body.Metascore) : NaN
  const imdbId = typeof body.imdbID === 'string' && /^tt\d{7,}$/.test(body.imdbID) ? body.imdbID : null
  return {
    imdb: Number.isFinite(imdbScore) && imdbScore >= 0 && imdbScore <= 10 ? Math.round(imdbScore * 10) / 10 : null,
    rt: Number.isInteger(rtRaw) && rtRaw >= 0 && rtRaw <= 100 ? rtRaw : null,
    metascore: Number.isInteger(metaRaw) && metaRaw >= 0 && metaRaw <= 100 ? metaRaw : null,
    imdb_id: imdbId,
  }
}

export function hasScores(movie: { imdb_rating: number | null; rt_score: number | null }): boolean {
  return movie.imdb_rating != null || movie.rt_score != null
}
