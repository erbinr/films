// Nota personal: del 1 al 10 en pasos de 0,5.
export const RATING_STEP = 0.5

export function clampRating(value: number, fallback = 7): number {
  if (!Number.isFinite(value)) return fallback
  return Math.min(10, Math.max(1, Math.round(value * 2) / 2))
}

// Notas que llegan de la base como texto o número («8.0», 7.5).
export function asRating(value: unknown): number | null {
  const parsed = typeof value === 'string' ? Number(value) : value
  return typeof parsed === 'number' && Number.isFinite(parsed) ? clampRating(parsed) : null
}
