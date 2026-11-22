export const ACCENTS = [
  { id: 'gold', label: 'Ámbar', value: '#e4c07a' },
  { id: 'amber', label: 'Naranja', value: '#e3944a' },
  { id: 'coral', label: 'Coral', value: '#e07a5f' },
  { id: 'rose', label: 'Rosa', value: '#d9899d' },
  { id: 'sage', label: 'Salvia', value: '#8fbf9f' },
  { id: 'sky', label: 'Cielo', value: '#7eb6d6' },
  { id: 'violet', label: 'Violeta', value: '#b7a0e0' },
  { id: 'cream', label: 'Crema', value: '#f4eee3' },
] as const

export type AccentId = (typeof ACCENTS)[number]['id']

export const DEFAULT_ACCENT: AccentId = 'gold'
const STORAGE_KEY = 'films.accent'

export function isAccentId(value: string | null | undefined): value is AccentId {
  return ACCENTS.some((item) => item.id === value)
}

export function accentValue(id: AccentId): string {
  return ACCENTS.find((item) => item.id === id)?.value ?? ACCENTS[0].value
}

export function readStoredAccent(): AccentId {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    return isAccentId(stored) ? stored : DEFAULT_ACCENT
  } catch {
    return DEFAULT_ACCENT
  }
}

export function applyAccent(id: AccentId) {
  document.documentElement.style.setProperty('--accent', accentValue(id))
  try {
    localStorage.setItem(STORAGE_KEY, id)
  } catch {
    // el color sigue aplicado en esta pestaña
  }
}
