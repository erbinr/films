import { describe, expect, it, vi } from 'vitest'
import {
  recalledScroll,
  rememberScroll,
  scheduleViewScroll,
  scrollActionFor,
  type ScrollPoint,
} from '@/lib/scroll'

describe('scrollActionFor', () => {
  it('al abrir una ficha (PUSH) o reemplazar, va al inicio; al volver (POP) restaura', () => {
    expect(scrollActionFor('PUSH')).toBe('top')
    expect(scrollActionFor('REPLACE')).toBe('top')
    expect(scrollActionFor('POP')).toBe('restore')
  })
  it('al reemplazar la URL en la misma página, deja el scroll donde está', () => {
    expect(scrollActionFor('REPLACE', true)).toBe('keep')
    expect(scrollActionFor('PUSH', true)).toBe('top')
  })
})

describe('rememberScroll', () => {
  it('guarda la posición de una ruta y la devuelve al volver', () => {
    const store = new Map<string, ScrollPoint>()
    rememberScroll(store, 'catalog', { x: 0, y: 840 })
    rememberScroll(store, 'movie', { x: 0, y: 0 })
    expect(recalledScroll(store, 'catalog')).toEqual({ x: 0, y: 840 })
    expect(recalledScroll(store, 'movie')).toEqual({ x: 0, y: 0 })
    expect(recalledScroll(store, 'unknown')).toBeNull()
  })
})

describe('scheduleViewScroll', () => {
  it('aplica el destino al momento y otra vez en frame y timeout', () => {
    const apply = vi.fn()
    const frames: Array<() => void> = []
    const delays: Array<() => void> = []
    const cancel = scheduleViewScroll(0, 0, apply, {
      frame: (cb) => {
        frames.push(cb)
        return frames.length
      },
      delay: (cb) => {
        delays.push(cb)
        return delays.length
      },
      cancelFrame: () => undefined,
      cancelDelay: () => undefined,
    })
    expect(apply).toHaveBeenCalledTimes(1)
    frames.shift()?.()
    expect(apply).toHaveBeenCalledTimes(2)
    frames.shift()?.()
    expect(apply).toHaveBeenCalledTimes(3)
    delays.shift()?.()
    expect(apply).toHaveBeenCalledTimes(4)
    expect(apply.mock.calls.every((call) => call[0] === 0 && call[1] === 0)).toBe(true)
    cancel()
  })
})
