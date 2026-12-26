// Ritmo con el que Filmy dice sus respuestas en el sorteo con IA. FilmsCore/Speech.swift repite estas mismas reglas.

const SECONDS_PER_WORD = 0.09
/** Un texto largo se dice más deprisa: nadie quiere esperar a que acabe. */
const MAX_SECONDS = 4

/** El texto partido en palabras, cada una con el espacio que la sigue. */
export function speechWords(text: string): string[] {
  return text.match(/\S+\s*/g) ?? []
}

export function speechSeconds(text: string): number {
  return Math.min(MAX_SECONDS, speechWords(text).length * SECONDS_PER_WORD)
}

/** Cuántas palabras ha dicho a los `elapsed` segundos. */
export function spokenWords(text: string, elapsed: number): number {
  const total = speechWords(text).length
  const seconds = speechSeconds(text)
  if (elapsed >= seconds) return total
  return Math.max(0, Math.ceil((elapsed / seconds) * total))
}
