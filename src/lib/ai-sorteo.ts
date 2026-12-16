// Sorteo con IA: lo que comparten la app y el Worker (tipos de la API y quién puede usarlo).
// El Worker es quien decide: comprueba el usuario autenticado contra esta lista y responde 403 al resto.

export const AI_USER_IDS: readonly string[] = [
  '7783d59f-dc24-4224-b6af-0ad15941890b', // Erbin
  '2a8ec8e3-a369-4771-8e06-6dee8208c7ec', // Vane
]

export function isAiUser(userId: string | null | undefined): boolean {
  return typeof userId === 'string' && AI_USER_IDS.includes(userId)
}

export type AiProvider = 'gemini' | 'claude'

export const AI_PROVIDERS: readonly AiProvider[] = ['gemini', 'claude']

export const AI_PROVIDER_LABEL: Record<AiProvider, string> = { gemini: 'Gemini', claude: 'Claude' }

export function isAiProvider(value: unknown): value is AiProvider {
  return value === 'gemini' || value === 'claude'
}

/** Gasto en USD, separado por proveedor, con el total. */
export type AiSpendBucket = { gemini: number; claude: number; total: number }

/** Gasto compartido de Erbin y Vane: desde siempre y en el mes en curso (hora de Lisboa). */
export type AiSpend = { total: AiSpendBucket; month: AiSpendBucket; calls: number }

export type AiStatus = {
  /** Proveedores con clave configurada en el Worker. */
  available: Record<AiProvider, boolean>
  /** Lo que eligió en Perfil (puede no tener clave). */
  preferred: AiProvider | null
  /** El que se usará: el preferido si tiene clave; si no, el otro; null si no hay ninguno. */
  active: AiProvider | null
  spend: AiSpend
}

export type AiPick = { id: string; reason: string; filled?: boolean }

export type AiTurn =
  | { role: 'user'; text: string }
  | { role: 'assistant'; text: string; picks: AiPick[]; provider: AiProvider; model: string }

export type AiSorteoResponse = {
  sessionId: string
  candidates: number
  turn: Extract<AiTurn, { role: 'assistant' }>
  spend: AiSpend
}

export const AI_MESSAGE_MAX = 400
export const AI_TURNS_MAX = 20

export function formatUsd(value: number): string {
  if (value === 0) return '0 $'
  const digits = value < 1 ? 4 : 2
  return `${value.toLocaleString('es', { minimumFractionDigits: digits, maximumFractionDigits: digits })} $`
}
