import { isHorrorMovie, shuffle, type SorteoOptions } from '../src/lib/sorteo'
import type { AiPick } from '../src/lib/ai-sorteo'
import type { MovieDetails, UserStatus } from '../src/lib/types'

// Contexto estable del chat: instrucciones + JSON compacto con todas las candidatas.
// Va al principio de cada llamada y no cambia durante la conversación, para que el proveedor lo
// sirva desde su caché de prompt. Cada película lleva una referencia corta (p1, p2…) en lugar del
// uuid: gasta menos tokens y la IA no puede inventarse un id con forma válida.

export const AI_INSTRUCTIONS = `Eres Filmy, el proyector animado de la app Films y asistente de «¿Qué vemos?», el sorteo de películas de una pareja que ve cine en casa en Portugal.
Recibes un JSON con las películas candidatas: solo esas cumplen los filtros del sorteo (géneros, duración máxima, plataformas, sin terror y sin lo que ya vieron u ocultaron).

Reglas:
- Recomienda SOLO películas de "candidatas", citándolas por su "r" (p1, p2…). Nunca inventes películas ni referencias.
- No repitas una película ya recomendada en esta conversación, salvo que la pidan expresamente; en ese caso pon "repetir": true.
- Si te piden más opciones, otras parecidas, algo más corto, más reciente, etc., elige entre las candidatas que encajen y explica el cambio de criterio.
- Usa "gustos" (notas de 1 a 10 que pusieron a lo que ya vieron) como señal de lo que les gusta. No recomiendes las de "gustos": ya las vieron.
- Responde en español latino, cercano y breve, tratándolos de ustedes. "mensaje": 1 a 3 frases. "motivo": una frase por película, concreta (género, director, reparto, notas, plataforma, duración, parecido con algo que valoraron bien).
- "tipo": "recomendaciones" si eliges películas; "respuesta" si solo contestas una pregunta (puedes citar películas ya recomendadas en "peliculas").
- Si ninguna candidata encaja con lo que piden, dilo en "mensaje" y deja "peliculas" vacío.

Campos de cada candidata: r = referencia, t = título original, es/pt/en = títulos traducidos (si difieren), a = año, g = géneros, min = minutos, dir = director, rep = reparto principal, pais = país de producción, imdb = nota IMDb, rt = Rotten Tomatoes (%), sin = sinopsis corta, ver = dónde verla en Portugal.`

export const AI_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    mensaje: { type: 'string', description: 'Texto breve para la pareja, en español.' },
    tipo: { type: 'string', enum: ['recomendaciones', 'respuesta'] },
    repetir: { type: 'boolean', description: 'true solo si piden expresamente volver a ver una ya recomendada.' },
    peliculas: {
      type: 'array',
      maxItems: 4,
      items: {
        type: 'object',
        properties: {
          ref: { type: 'string', description: 'Referencia de la candidata (p1, p2…).' },
          motivo: { type: 'string', description: 'Por qué esta película, en una frase.' },
        },
        required: ['ref', 'motivo'],
        additionalProperties: false,
      },
    },
  },
  required: ['mensaje', 'tipo', 'repetir', 'peliculas'],
  additionalProperties: false,
} as const

export type AiRawReply = {
  mensaje: string
  tipo: 'recomendaciones' | 'respuesta'
  repetir: boolean
  peliculas: Array<{ ref: string; motivo: string }>
}

/** Lee la respuesta JSON de la IA de forma defensiva (el esquema ayuda, pero no se da por hecho). */
export function parseRawReply(text: string): AiRawReply | null {
  let value: unknown
  try {
    value = JSON.parse(text.trim().replace(/^```(?:json)?\s*|\s*```$/g, ''))
  } catch {
    return null
  }
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  const mensaje = typeof record.mensaje === 'string' ? record.mensaje.trim().slice(0, 1200) : ''
  const peliculas = Array.isArray(record.peliculas)
    ? record.peliculas
        .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
        .map((item) => ({
          ref: typeof item.ref === 'string' ? item.ref.trim() : '',
          motivo: typeof item.motivo === 'string' ? item.motivo.trim().slice(0, 400) : '',
        }))
        .filter((item) => item.ref)
    : []
  if (!mensaje && peliculas.length === 0) return null
  return {
    mensaje,
    tipo: record.tipo === 'respuesta' ? 'respuesta' : 'recomendaciones',
    repetir: record.repetir === true,
    peliculas,
  }
}

export type TasteEntry = { title: string; year: number | null; ratings: Record<string, number> }

export type ContextInput = {
  candidates: MovieDetails[]
  options: SorteoOptions
  forTwo: boolean
  country: string
  people: string[]
  tastes: TasteEntry[]
  providerNames: Record<string, string>
  rand?: () => number
}

export type BuiltContext = {
  /** JSON que va tal cual a la IA. */
  json: string
  /** refs[i] es el id de la candidata "p{i+1}". */
  refs: string[]
}

const SYNOPSIS_MAX = 220

export function buildContext(input: ContextInput): BuiltContext {
  // Orden barajado una vez por contexto: evita que la IA prefiera siempre las primeras del catálogo.
  const ordered = shuffle(input.candidates, input.rand)
  const refs = ordered.map((movie) => movie.id)
  const candidatas = ordered.map((movie, index) => compactMovie(movie, `p${index + 1}`, input.country, input.providerNames))
  const body = {
    pais: input.country,
    filtros: {
      para: input.forTwo ? 'los dos' : 'una persona',
      generos: input.options.genres.length > 0 ? input.options.genres : 'cualquiera',
      duracion_max: input.options.maxRuntime ?? 'sin límite',
      incluir_comprar: input.options.includeBuy,
    },
    personas: input.people,
    gustos: input.tastes.map((entry) => ({ t: entry.year ? `${entry.title} (${entry.year})` : entry.title, notas: entry.ratings })),
    candidatas,
  }
  return { json: JSON.stringify(body), refs }
}

function compactMovie(movie: MovieDetails, ref: string, country: string, providerNames: Record<string, string>) {
  const original = movie.original_title || movie.title
  const other = (value: string | null) => (value && value !== original ? value : undefined)
  const cast = (movie.main_cast ?? [])
    .slice()
    .sort((a, b) => a.order - b.order)
    .slice(0, 5)
    .map((member) => member.name)
  const offers = movie.availability.filter((row) => row.country === country)
  const ver = [...new Set(offers.map((row) => `${providerNames[row.provider] ?? row.provider}${row.type === 'subscription' ? '' : row.type === 'rent' ? ' (alquiler)' : ' (compra)'}`))]
  const synopsis = movie.overview ? shorten(movie.overview, SYNOPSIS_MAX) : undefined
  const compact: Record<string, unknown> = {
    r: ref,
    t: original,
    es: other(movie.title_es),
    pt: other(movie.title_pt),
    en: other(movie.title_en),
    a: movie.year ?? undefined,
    g: movie.genres.length > 0 ? movie.genres : undefined,
    min: movie.runtime ?? undefined,
    dir: movie.director ?? undefined,
    rep: cast.length > 0 ? cast : undefined,
    pais: movie.country_code ?? undefined,
    imdb: movie.imdb_rating ?? undefined,
    rt: movie.rt_score ?? undefined,
    sin: synopsis,
    ver,
  }
  return Object.fromEntries(Object.entries(compact).filter(([, value]) => value !== undefined))
}

function shorten(text: string, max: number): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (clean.length <= max) return clean
  const cut = clean.slice(0, max)
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), max - 20))}…`
}

const TASTES_TOP = 30
const TASTES_LOW = 10

/**
 * Señal de gustos: las vistas con nota de cualquiera de los miembros, sin repetir película.
 * Las mejor valoradas y unas pocas de las peor valoradas, para no inflar el contexto.
 */
export function buildTastes(
  movies: Array<Pick<MovieDetails, 'id' | 'title' | 'original_title' | 'year'>>,
  statuses: UserStatus[],
  names: Record<string, string>,
): TasteEntry[] {
  const byId = new Map(movies.map((movie) => [movie.id, movie]))
  const rated = new Map<string, Record<string, number>>()
  for (const row of statuses) {
    if (row.status !== 'watched' || row.rating == null || !byId.has(row.movie_id)) continue
    const name = names[row.user_id] ?? 'Alguien'
    const entry = rated.get(row.movie_id) ?? {}
    entry[name] = row.rating
    rated.set(row.movie_id, entry)
  }
  const average = (ratings: Record<string, number>) => {
    const values = Object.values(ratings)
    return values.reduce((sum, value) => sum + value, 0) / Math.max(values.length, 1)
  }
  const sorted = [...rated.entries()].sort((a, b) => average(b[1]) - average(a[1]) || a[0].localeCompare(b[0]))
  const top = sorted.slice(0, TASTES_TOP)
  const low = sorted.slice(TASTES_TOP).slice(-TASTES_LOW)
  return [...top, ...low].map(([id, ratings]) => {
    const movie = byId.get(id)
    return { title: movie?.original_title || movie?.title || '', year: movie?.year ?? null, ratings }
  })
}

/** Mensaje de cada turno: lo que pide la persona más el estado que la IA debe respetar. */
export function turnPrompt(input: {
  first: boolean
  count: number
  userText?: string
  recommendedRefs: string[]
  unavailableRefs: string[]
}): string {
  const lines: string[] = []
  if (input.first) {
    lines.push(
      input.count === 1
        ? 'Elige 1 película de las candidatas y explica por qué.'
        : `Elige ${input.count} películas distintas de las candidatas y explica por qué cada una.`,
    )
  } else {
    lines.push(`Mensaje: ${input.userText ?? ''}`)
    lines.push(`Si piden más opciones sin decir cuántas, elige ${input.count}. Máximo 4 por respuesta.`)
  }
  if (input.recommendedRefs.length > 0) lines.push(`Ya recomendadas en esta conversación: ${input.recommendedRefs.join(', ')}.`)
  if (input.unavailableRefs.length > 0) lines.push(`Ya no disponibles (las vieron u ocultaron hace poco): ${input.unavailableRefs.join(', ')}.`)
  return lines.join('\n')
}

export type SanitizeInput = {
  reply: AiRawReply
  /** refs[i] = id de "p{i+1}". */
  refs: string[]
  /** Ids que ahora mismo siguen siendo candidatas válidas (sin terror, sin vistas ni ocultas). */
  valid: Set<string>
  /** Ids de terror según los datos actuales (por si cambió algún género). */
  horror: Set<string>
  /** Ya recomendadas en la conversación. */
  recommended: Set<string>
  /** Cuántas hay que dar si la IA da menos de las pedidas. */
  wanted: number
  rand?: () => number
}

/**
 * Filtra lo que devuelve la IA: fuera referencias inventadas, ids que no son candidatas, terror y
 * repetidas (salvo que se pidieran). Si es una tanda de recomendaciones y faltan, completa al azar
 * con otras candidatas válidas que aún no salieron.
 */
export function sanitizePicks(input: SanitizeInput): AiPick[] {
  const picks: AiPick[] = []
  const seen = new Set<string>()
  const allowRepeat = input.reply.repetir || input.reply.tipo === 'respuesta'
  const max = Math.min(4, Math.max(input.wanted, 0))
  const limit = input.reply.tipo === 'respuesta' ? 4 : max
  for (const item of input.reply.peliculas) {
    if (picks.length >= limit) break
    const match = /^p(\d+)$/i.exec(item.ref)
    const id = match ? input.refs[Number(match[1]) - 1] : undefined
    if (!id || seen.has(id)) continue
    if (!input.valid.has(id) || input.horror.has(id)) continue
    if (input.recommended.has(id) && !allowRepeat) continue
    seen.add(id)
    picks.push({ id, reason: item.motivo || 'Encaja con lo que pidieron.' })
  }
  if (input.reply.tipo === 'recomendaciones' && picks.length < max) {
    const pool = input.refs.filter((id) => input.valid.has(id) && !input.horror.has(id) && !input.recommended.has(id) && !seen.has(id))
    for (const id of shuffle(pool, input.rand)) {
      if (picks.length >= max) break
      picks.push({ id, reason: 'Añadida para completar las opciones: cumple los filtros del sorteo.', filled: true })
    }
  }
  return picks
}

/** Cuántas dar en esta respuesta: en el primer turno, las del formulario; luego, las que proponga la IA (o la cantidad del formulario). */
export function wantedPicks(first: boolean, count: number, reply: AiRawReply): number {
  if (first) return count
  if (reply.tipo === 'respuesta') return 0
  return Math.min(4, reply.peliculas.length > 0 ? reply.peliculas.length : count)
}

/** Ids de las candidatas (de la sesión) que ya no sirven con los datos actuales. */
export function currentlyValid(
  refs: string[],
  movies: Map<string, Pick<MovieDetails, 'id' | 'genres'>>,
  statuses: UserStatus[],
): { valid: Set<string>; horror: Set<string> } {
  const blocked = new Set(statuses.filter((row) => row.status === 'watched' || row.status === 'not_interested').map((row) => row.movie_id))
  const valid = new Set<string>()
  const horror = new Set<string>()
  for (const id of refs) {
    const movie = movies.get(id)
    if (!movie) continue
    if (isHorrorMovie(movie as MovieDetails)) {
      horror.add(id)
      continue
    }
    if (!blocked.has(id)) valid.add(id)
  }
  return { valid, horror }
}
