// Último modo de Hoy (casa o cine). Al volver a Hoy se abre el que usaron por última vez.
const KEY = 'films.hoy-mode'

export type HoyMode = 'casa' | 'cine'

export function readHoyMode(): HoyMode {
  try {
    return localStorage.getItem(KEY) === 'cine' ? 'cine' : 'casa'
  } catch {
    return 'casa'
  }
}

export function rememberHoyMode(mode: HoyMode) {
  try {
    localStorage.setItem(KEY, mode)
  } catch {
    // sin almacenamiento: no se recuerda
  }
}
