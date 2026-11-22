export type SynopsisSource = 'catalog' | 'tmdb-es' | 'tmdb-pt' | 'tmdb-en' | 'nos' | 'none'

export function pickSynopsis(input: {
  catalog: string | null
  es: string | null
  pt: string | null
  en: string | null
  nos: string | null
}): { overview: string | null; source: SynopsisSource } {
  const catalog = clean(input.catalog)
  if (catalog) return { overview: catalog, source: 'catalog' }
  const es = clean(input.es)
  if (es) return { overview: es, source: 'tmdb-es' }
  const pt = clean(input.pt)
  if (pt) return { overview: pt, source: 'tmdb-pt' }
  const en = clean(input.en)
  if (en) return { overview: en, source: 'tmdb-en' }
  const nos = clean(input.nos)
  if (nos) return { overview: nos, source: 'nos' }
  return { overview: null, source: 'none' }
}

function clean(value: string | null): string | null {
  const trimmed = value?.replace(/\s+/g, ' ').trim()
  return trimmed ? trimmed : null
}
