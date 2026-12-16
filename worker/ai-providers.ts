import Anthropic from '@anthropic-ai/sdk'
import type { AiProvider } from '../src/lib/ai-sorteo'
import { AI_RESPONSE_SCHEMA } from './ai-context'
import { claudeUsage, geminiUsage, type AiUsage } from './ai-pricing'

// Llamadas a Gemini y a Claude. Las claves solo viven en el Worker (secretos) y nunca se registran.
// En los dos, el orden es: instrucciones → JSON de candidatas → historial → mensaje nuevo, para que el
// prefijo estable salga de la caché de prompt del proveedor.

export type AiEnv = {
  GEMINI_API_KEY?: string
  ANTHROPIC_API_KEY?: string
  GEMINI_MODEL?: string
  CLAUDE_MODEL?: string
}

export const DEFAULT_MODELS: Record<AiProvider, string> = {
  gemini: 'gemini-3.1-flash-lite',
  claude: 'claude-haiku-5-5',
}

export function modelFor(env: AiEnv, provider: AiProvider): string {
  const configured = provider === 'gemini' ? env.GEMINI_MODEL : env.CLAUDE_MODEL
  return configured?.trim() || DEFAULT_MODELS[provider]
}

export function availableProviders(env: AiEnv): Record<AiProvider, boolean> {
  return { gemini: Boolean(env.GEMINI_API_KEY?.trim()), claude: Boolean(env.ANTHROPIC_API_KEY?.trim()) }
}

/** El preferido si tiene clave; si no, el otro si la tiene; si no, ninguno. */
export function pickProvider(preferred: AiProvider | null, available: Record<AiProvider, boolean>): AiProvider | null {
  const first: AiProvider = preferred ?? 'gemini'
  const second: AiProvider = first === 'gemini' ? 'claude' : 'gemini'
  if (available[first]) return first
  if (available[second]) return second
  return null
}

export type ApiMessage = { role: 'user' | 'assistant'; content: string }

export type AiCall = {
  provider: AiProvider
  model: string
  instructions: string
  context: string
  history: ApiMessage[]
  prompt: string
  timeoutMs?: number
  fetchImpl?: typeof fetch
}

export type AiResult = { text: string; usage: AiUsage }

export class AiError extends Error {
  readonly kind: 'timeout' | 'provider' | 'refusal' | 'empty'
  /** Tokens gastados aunque la respuesta no sirva (se registran igual). */
  readonly usage: AiUsage | null
  constructor(kind: AiError['kind'], message: string, usage: AiUsage | null = null) {
    super(message)
    this.name = 'AiError'
    this.kind = kind
    this.usage = usage
  }
}

export const AI_TIMEOUT_MS = 25_000
const MAX_OUTPUT_TOKENS = 4000

export async function callAi(call: AiCall, env: AiEnv): Promise<AiResult> {
  if (call.provider === 'gemini') return callGemini(call, env.GEMINI_API_KEY ?? '')
  return callClaude(call, env.ANTHROPIC_API_KEY ?? '')
}

async function callGemini(call: AiCall, apiKey: string): Promise<AiResult> {
  const doFetch = call.fetchImpl ?? fetch
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), call.timeoutMs ?? AI_TIMEOUT_MS)
  let response: Response
  try {
    response = await doFetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(call.model)}:generateContent`, {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        // Instrucciones y JSON en systemInstruction: prefijo idéntico en cada turno (caché implícita de Gemini).
        systemInstruction: { parts: [{ text: call.instructions }, { text: call.context }] },
        contents: [...call.history, { role: 'user', content: call.prompt }].map((message) => ({
          role: message.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: message.content }],
        })),
        generationConfig: {
          responseMimeType: 'application/json',
          responseJsonSchema: AI_RESPONSE_SCHEMA,
          maxOutputTokens: MAX_OUTPUT_TOKENS,
          thinkingConfig: { thinkingLevel: 'low' },
        },
      }),
    })
  } catch (error) {
    if (controller.signal.aborted) throw new AiError('timeout', 'Gemini tardó demasiado.')
    throw new AiError('provider', `Gemini no respondió: ${error instanceof Error ? error.message : 'error de red'}`)
  } finally {
    clearTimeout(timer)
  }
  if (!response.ok) {
    // Solo el código y un trozo del error: nunca la petición (lleva la clave en la cabecera).
    const detail = (await response.text().catch(() => '')).slice(0, 200)
    throw new AiError('provider', `Gemini ${response.status}: ${detail}`)
  }
  const body = (await response.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> }; finishReason?: string }>
    usageMetadata?: Parameters<typeof geminiUsage>[0]
    promptFeedback?: { blockReason?: string }
  }
  const usage = geminiUsage(body.usageMetadata)
  if (body.promptFeedback?.blockReason) throw new AiError('refusal', `Gemini bloqueó la petición (${body.promptFeedback.blockReason}).`, usage)
  const text = (body.candidates?.[0]?.content?.parts ?? [])
    .filter((part) => !part.thought)
    .map((part) => part.text ?? '')
    .join('')
  if (!text.trim()) throw new AiError('empty', `Gemini no devolvió texto (${body.candidates?.[0]?.finishReason ?? 'sin motivo'}).`, usage)
  return { text, usage }
}

async function callClaude(call: AiCall, apiKey: string): Promise<AiResult> {
  const client = new Anthropic({
    apiKey,
    fetch: call.fetchImpl,
    timeout: call.timeoutMs ?? AI_TIMEOUT_MS,
    maxRetries: 1,
  })
  let response: Anthropic.Message
  try {
    response = await client.messages.create({
      model: call.model,
      max_tokens: MAX_OUTPUT_TOKENS,
      // Dos marcas de caché: el prefijo estable (instrucciones + JSON) y, con la automática, el historial.
      cache_control: { type: 'ephemeral' },
      system: [
        { type: 'text', text: call.instructions },
        { type: 'text', text: call.context, cache_control: { type: 'ephemeral' } },
      ],
      messages: [...call.history, { role: 'user', content: call.prompt }],
      output_config: { effort: 'low', format: { type: 'json_schema', schema: AI_RESPONSE_SCHEMA as unknown as Record<string, unknown> } },
    })
  } catch (error) {
    if (error instanceof Anthropic.APIConnectionTimeoutError) throw new AiError('timeout', 'Claude tardó demasiado.')
    if (error instanceof Anthropic.APIError) throw new AiError('provider', `Claude ${error.status ?? ''}: ${error.message.slice(0, 200)}`)
    throw new AiError('provider', `Claude no respondió: ${error instanceof Error ? error.message : 'error de red'}`)
  }
  const usage = claudeUsage(response.usage)
  if (response.stop_reason === 'refusal') throw new AiError('refusal', 'Claude rechazó la petición.', usage)
  const text = response.content.map((block) => (block.type === 'text' ? block.text : '')).join('')
  if (!text.trim()) throw new AiError('empty', `Claude no devolvió texto (${response.stop_reason ?? 'sin motivo'}).`, usage)
  return { text, usage }
}
