import { useSyncExternalStore } from 'react'

// Qué animaciones de temporada quiere ver esta persona. Se guarda en este navegador, no en la cuenta.
const KEY = 'films.animations'

export type Animations = { santa: boolean; fireworks: boolean }

export const DEFAULT_ANIMATIONS: Animations = { santa: true, fireworks: true }

export function parseAnimations(raw: string | null): Animations {
  try {
    const saved = JSON.parse(raw ?? '{}') as Partial<Record<keyof Animations, unknown>> | null
    return { santa: saved?.santa !== false, fireworks: saved?.fireworks !== false }
  } catch {
    return DEFAULT_ANIMATIONS
  }
}

function read(): Animations {
  try {
    return parseAnimations(localStorage.getItem(KEY))
  } catch {
    return DEFAULT_ANIMATIONS
  }
}

let current: Animations | null = null
const listeners = new Set<() => void>()

function snapshot(): Animations {
  current ??= read()
  return current
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function setAnimations(patch: Partial<Animations>) {
  current = { ...snapshot(), ...patch }
  try {
    localStorage.setItem(KEY, JSON.stringify(current))
  } catch {
    // sin almacenamiento: vale hasta cerrar la página
  }
  listeners.forEach((listener) => listener())
}

export function useAnimations(): Animations {
  return useSyncExternalStore(subscribe, snapshot, () => DEFAULT_ANIMATIONS)
}
