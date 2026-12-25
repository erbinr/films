export type TitleLine = {
  /** Idioma del título: ES, PT, EN o el del original si no se escribe con letras latinas. */
  label: string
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

/** El título grande es el original. Si no usa letras latinas (RRR, Parásitos), va el que se puede leer y el original pasa debajo. */
export function displayTitles(movie: TitleSource): MovieTitles {
  const original = (movie.original_title?.trim() || movie.title).trim()
  const language = (movie.original_language ?? '').toLowerCase()
  const readable = isLatin(original) ? null : [movie.title_es, movie.title_en, movie.title_pt].map((text) => text?.trim()).find((text) => text && isLatin(text))
  const primary = readable || original
  const wanted = secondaryLanguages(language)
  const labels = { es: 'ES', pt: 'PT', en: 'EN' }
  const values = { es: movie.title_es, pt: movie.title_pt, en: movie.title_en }
  const seen = new Set<string>([fold(primary)])
  const secondary: TitleLine[] = readable ? [{ label: language.toUpperCase(), text: original }] : []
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

/** Falso solo si hay letras y ninguna es latina: «1917» o «PERFECT DAYS» valen. */
function isLatin(text: string): boolean {
  return /\p{Script=Latin}/u.test(text) || !/\p{L}/u.test(text)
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
