export type TitleLabel = 'ES' | 'PT' | 'EN'

export type TitleLine = {
  label: TitleLabel
  text: string
}

export type MovieTitles = {
  primary: string
  secondary: TitleLine[]
}

type TitleSource = {
  title: string
  original_title: string | null
  original_language: string | null
  title_es: string | null
  title_pt: string | null
  title_en: string | null
}

export function displayTitles(movie: TitleSource): MovieTitles {
  const primary = (movie.original_title?.trim() || movie.title).trim()
  const language = (movie.original_language ?? '').toLowerCase()
  const wanted = secondaryLanguages(language)
  const labels: Record<(typeof wanted)[number], TitleLabel> = { es: 'ES', pt: 'PT', en: 'EN' }
  const values = { es: movie.title_es, pt: movie.title_pt, en: movie.title_en }
  const seen = new Set<string>([fold(primary)])
  const secondary: TitleLine[] = []
  for (const key of wanted) {
    const text = values[key]?.trim()
    if (!text) continue
    const folded = fold(text)
    if (seen.has(folded)) continue
    seen.add(folded)
    secondary.push({ label: labels[key], text })
  }
  return { primary, secondary }
}

function secondaryLanguages(language: string): Array<'es' | 'pt' | 'en'> {
  if (language === 'en') return ['es', 'pt']
  if (language === 'es') return ['pt', 'en']
  if (language === 'pt') return ['es', 'en']
  return ['es', 'en']
}

function fold(value: string): string {
  return value.normalize('NFC').toLocaleLowerCase('es').replace(/\s+/g, ' ').trim()
}
