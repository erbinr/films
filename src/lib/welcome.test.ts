import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { opensOnMovie, rememberWelcome, wasWelcomed } from '@/lib/welcome'

describe('bienvenida', () => {
  beforeEach(() => {
    const saved = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => void saved.set(key, value),
    })
  })
  afterEach(() => vi.unstubAllGlobals())

  it('sale una sola vez', () => {
    expect(wasWelcomed()).toBe(false)
    rememberWelcome()
    expect(wasWelcomed()).toBe(true)
  })

  it('sin almacenamiento no sale, porque saldría siempre', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('bloqueado')
      },
      setItem: () => {
        throw new Error('bloqueado')
      },
    })
    expect(() => rememberWelcome()).not.toThrow()
    expect(wasWelcomed()).toBe(true)
  })

  it('no tapa el enlace directo a una película', () => {
    expect(opensOnMovie('/pelicula/abc')).toBe(true)
    expect(opensOnMovie('/')).toBe(false)
    expect(opensOnMovie('/catalogo')).toBe(false)
  })
})
