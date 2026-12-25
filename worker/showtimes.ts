// Funciones de Forum Madeira según Google, leídas con SerpApi (https://serpapi.com/showtimes-results).
// Google da los días con funciones hasta el miércoles, con las horas de cada película; no da sala ni versión.

/** version, format y room siguen en la forma de la API porque la web y la app de iOS ya las leen; Google no las da. */
export type ShowSession = {
  date: string
  time: string
  version: string | null
  format: string | null
  room: string | null
}

export type Showing = { title: string; sessions: ShowSession[] }

const DAY_MS = 86_400_000
const WEEKDAYS = ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado']

export function showtimesUrl(apiKey: string): string {
  const params = new URLSearchParams({
    engine: 'google',
    q: 'Cinemas NOS Forum Madeira Funchal sessões',
    location: 'Funchal,Madeira,Portugal',
    google_domain: 'google.pt',
    gl: 'pt',
    hl: 'pt-pt',
    api_key: apiKey,
  })
  return `https://serpapi.com/search.json?${params.toString()}`
}

/**
 * Películas con sus funciones, a partir de la respuesta de SerpApi. `today` es el día de Lisboa en que se pidió.
 * Lanza si la respuesta no es del cine o no trae funciones: así un fallo nunca vacía el cartel guardado.
 */
export function parseShowtimes(payload: unknown, today: string): Showing[] {
  const body = record(payload)
  if (typeof body.error === 'string') throw new Error(`SerpApi: ${body.error.slice(0, 160)}`)
  const place = `${text(record(body.knowledge_graph).title) ?? ''} ${text(record(body.search_information).results_for) ?? ''}`
  if (!fold(place).includes('forum madeira')) throw new Error('SerpApi: la respuesta no es de Forum Madeira')

  const showings = new Map<string, Showing>()
  for (const item of list(body.showtimes)) {
    const day = record(item)
    const date = resolveDate(text(day.day), text(day.date), today)
    if (!date) continue
    for (const entry of list(day.movies)) {
      const movie = record(entry)
      const title = text(movie.name)
      if (!title) continue
      const showing = showings.get(title) ?? { title, sessions: [] }
      for (const time of list(movie.showing).flatMap((group) => list(record(group).time))) {
        const clock = clockTime(time)
        if (!clock || showing.sessions.some((session) => session.date === date && session.time === clock)) continue
        showing.sessions.push({ date, time: clock, version: null, format: null, room: null })
      }
      if (showing.sessions.length > 0) showings.set(title, showing)
    }
  }
  if (showings.size === 0) throw new Error('SerpApi: Google no trae funciones')
  for (const showing of showings.values()) {
    showing.sessions.sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`))
  }
  return [...showings.values()]
}

/** «Hoje», «Amanhã» o «domingo» + «27/12» (sin año) → AAAA-MM-DD. */
export function resolveDate(day: string | null, date: string | null, today: string): string | null {
  const match = date ? /^(\d{1,2})\/(\d{1,2})$/.exec(date) : null
  if (match) {
    const suffix = `-${match[2]?.padStart(2, '0')}-${match[1]?.padStart(2, '0')}`
    const year = Number(today.slice(0, 4))
    // Google solo enseña días próximos: en diciembre, «02/01» ya es del año siguiente.
    const candidates = [`${year}${suffix}`, `${year + 1}${suffix}`]
    return candidates.find((value) => value >= today && Number.isFinite(Date.parse(value))) ?? null
  }
  const label = fold(day ?? '')
  if (label === 'hoje') return today
  if (label === 'amanha') return shift(today, 1)
  const weekday = WEEKDAYS.indexOf(label.replace(/ feira$/, ''))
  if (weekday < 0) return null
  return shift(today, (weekday - new Date(`${today}T12:00:00Z`).getUTCDay() + 7) % 7)
}

/** Título comparable: sin tildes, sin signos y sin la marca de versión que NOS pone al final. */
export function fold(value: string): string {
  return value
    .replace(/\s+\((?:VO|VP|Dob)\)\s*$/i, '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/**
 * Parecido entre dos títulos, de 0 a 1. Google y NOS no siempre escriben igual («Astérix - Le Royaume de Nubie»,
 * «Astérix et le Royaume de Nubie»). Si los números no coinciden son películas distintas («Angry Birds 2» y «3»).
 */
export function titleLikeness(left: string, right: string): number {
  const a = fold(left)
  const b = fold(right)
  if (!a || !b) return 0
  if (a === b) return 1
  const [wordsA, wordsB] = [new Set(a.split(' ')), new Set(b.split(' '))]
  const numbers = (words: Set<string>) => [...words].filter((word) => /^\d+$/.test(word)).sort().join()
  if (numbers(wordsA) !== numbers(wordsB)) return 0
  const shared = [...wordsA].filter((word) => wordsB.has(word)).length
  return shared / Math.max(wordsA.size, wordsB.size)
}

function clockTime(value: unknown): string | null {
  const match = typeof value === 'string' ? /^(\d{1,2}):(\d{2})$/.exec(value.trim()) : null
  if (!match || Number(match[1]) > 23 || Number(match[2]) > 59) return null
  return `${match[1]?.padStart(2, '0')}:${match[2]}`
}

function shift(date: string, days: number): string {
  return new Date(Date.parse(`${date}T12:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10)
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
}

function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : []
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}
