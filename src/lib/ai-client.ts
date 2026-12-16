import { authHeaders } from '@/lib/session'
import type { SorteoOptions } from '@/lib/sorteo'
import type { AiSorteoResponse, AiStatus } from '@/lib/ai-sorteo'

// Llamadas del navegador al sorteo con IA. Las claves y la IA viven en el Worker; aquí solo va el token de sesión.

export class AiRequestError extends Error {
  readonly status: number
  /** El Worker sugiere ofrecer el sorteo al azar. */
  readonly fallback: boolean
  constructor(message: string, status: number, fallback: boolean) {
    super(message)
    this.name = 'AiRequestError'
    this.status = status
    this.fallback = fallback
  }
}

const CLIENT_TIMEOUT_MS = 45_000

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), CLIENT_TIMEOUT_MS)
  let response: Response
  try {
    response = await fetch(path, {
      ...init,
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json', ...(await authHeaders()), ...(init.headers ?? {}) },
    })
  } catch {
    throw new AiRequestError(
      controller.signal.aborted ? 'La IA tardó demasiado.' : 'Sin conexión con el servidor.',
      0,
      true,
    )
  } finally {
    window.clearTimeout(timer)
  }
  const body = (await response.json().catch(() => ({}))) as { error?: string; fallback?: boolean }
  if (!response.ok) throw new AiRequestError(body.error || 'No se pudo usar el sorteo con IA.', response.status, body.fallback !== false)
  return body as T
}

export function fetchAiStatus(): Promise<AiStatus> {
  return call<AiStatus>('/api/ai/status')
}

export function startAiSorteo(options: SorteoOptions, country: string): Promise<AiSorteoResponse> {
  return call<AiSorteoResponse>('/api/ai/sorteo', { method: 'POST', body: JSON.stringify({ options, country }) })
}

export function sendAiMessage(sessionId: string, text: string): Promise<AiSorteoResponse> {
  return call<AiSorteoResponse>(`/api/ai/sorteo/${sessionId}`, { method: 'POST', body: JSON.stringify({ text }) })
}
