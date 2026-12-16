import type { AiProvider } from '../src/lib/ai-sorteo'

// Precios en USD por millón de tokens. Para actualizarlos, cambia solo esta tabla.
// Fuentes (comprobadas el 16-dic-2026):
//  - Gemini: https://ai.google.dev/gemini-api/docs/pricing (gemini-3.1-flash-lite, nivel de pago)
//  - Claude: https://platform.claude.com/docs/en/about-claude/pricing (Claude Haiku 5.5)
// La clave es el id del modelo o su comienzo: «claude-haiku-5-5» vale también para un id con sufijo.

export type ModelPrice = {
  /** Entrada sin caché. */
  input: number
  /** Entrada leída de la caché del proveedor. */
  cachedInput: number
  /** Escritura en caché (solo Claude cobra aparte la creación de la caché de 5 minutos). */
  cacheWrite: number
  /** Salida, con el razonamiento incluido. */
  output: number
  /** Precio por encima de cierto tamaño de prompt (todo el prompt cuenta: caché incluida). */
  longContext?: { aboveTokens: number; input: number; cachedInput: number; cacheWrite: number; output: number }
}

export const MODEL_PRICES: Record<string, ModelPrice> = {
  'gemini-3.1-flash-lite': { input: 0.25, cachedInput: 0.025, cacheWrite: 0, output: 1.5 },
  'claude-haiku-5-5': {
    input: 0.1,
    cachedInput: 0.01,
    cacheWrite: 0.125,
    output: 0.5,
    longContext: { aboveTokens: 100_000, input: 0.5, cachedInput: 0.05, cacheWrite: 0.625, output: 2.5 },
  },
}

/** Tokens de una llamada, ya normalizados. `input` es solo la entrada sin caché. */
export type AiUsage = {
  input: number
  output: number
  cached: number
  cacheWrite: number
}

export function priceFor(model: string): ModelPrice | null {
  const exact = MODEL_PRICES[model]
  if (exact) return exact
  const prefix = Object.keys(MODEL_PRICES)
    .filter((key) => model.startsWith(key))
    .sort((a, b) => b.length - a.length)[0]
  return prefix ? (MODEL_PRICES[prefix] ?? null) : null
}

/** Coste en USD, redondeado a 6 decimales. Modelo sin precio → null (se registra igual, sin coste). */
export function costUsd(model: string, usage: AiUsage): number | null {
  const price = priceFor(model)
  if (!price) return null
  const promptTokens = usage.input + usage.cached + usage.cacheWrite
  const tier = price.longContext && promptTokens > price.longContext.aboveTokens ? price.longContext : price
  const cost =
    (usage.input * tier.input + usage.cached * tier.cachedInput + usage.cacheWrite * tier.cacheWrite + usage.output * tier.output) /
    1_000_000
  return Math.round(cost * 1_000_000) / 1_000_000
}

/** Gemini: promptTokenCount incluye lo cacheado; el razonamiento (thoughts) se cobra como salida. */
export function geminiUsage(meta: {
  promptTokenCount?: number
  cachedContentTokenCount?: number
  candidatesTokenCount?: number
  thoughtsTokenCount?: number
} | undefined): AiUsage {
  const prompt = meta?.promptTokenCount ?? 0
  const cached = Math.min(prompt, meta?.cachedContentTokenCount ?? 0)
  return {
    input: prompt - cached,
    cached,
    cacheWrite: 0,
    output: (meta?.candidatesTokenCount ?? 0) + (meta?.thoughtsTokenCount ?? 0),
  }
}

/** Claude: input_tokens ya excluye lo leído y lo escrito en caché. */
export function claudeUsage(usage: {
  input_tokens?: number | null
  output_tokens?: number | null
  cache_read_input_tokens?: number | null
  cache_creation_input_tokens?: number | null
} | undefined): AiUsage {
  return {
    input: usage?.input_tokens ?? 0,
    cached: usage?.cache_read_input_tokens ?? 0,
    cacheWrite: usage?.cache_creation_input_tokens ?? 0,
    output: usage?.output_tokens ?? 0,
  }
}

export type SpendRow = { provider: AiProvider; cost_usd: number | string | null; created_at: string }
