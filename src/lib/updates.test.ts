import { describe, expect, it } from 'vitest'
import { decideUpdate, isNewerVersion, parseVersionInfo, reconcileReloadAttempt, updateKey, UPDATE_FAILED_KEY, UPDATE_RELOAD_KEY } from '@/lib/updates'

const current = { version: '0.7.0', buildId: 'abc' }
const next = { version: '0.7.0', buildId: 'def' }

describe('parseVersionInfo', () => {
  it('exige version y buildId', () => {
    expect(parseVersionInfo({ version: '0.7.0', buildId: 'abc' })).toEqual(current)
    expect(parseVersionInfo({ version: '0.7.0' })).toBeNull()
    expect(parseVersionInfo(null)).toBeNull()
  })
})

describe('decideUpdate', () => {
  it('no hace nada si es la misma versión', () => {
    expect(decideUpdate({ current, remote: current, midInteraction: false, failedBuildId: null })).toBe('none')
  })

  it('recarga sola si no hay una interacción a medias', () => {
    expect(decideUpdate({ current, remote: next, midInteraction: false, failedBuildId: null })).toBe('reload')
  })

  it('pide confirmación si hay un modal o un campo activo', () => {
    expect(decideUpdate({ current, remote: next, midInteraction: true, failedBuildId: null })).toBe('prompt')
  })

  it('no entra en un bucle si la recarga no trajo la versión nueva', () => {
    expect(
      decideUpdate({ current, remote: next, midInteraction: false, failedBuildId: updateKey(next) }),
    ).toBe('prompt')
  })
})

describe('isNewerVersion', () => {
  it('detecta cambio de versión o de build', () => {
    expect(isNewerVersion(current, { version: '0.7.1', buildId: 'abc' })).toBe(true)
    expect(isNewerVersion(current, current)).toBe(false)
  })
})

describe('reconcileReloadAttempt', () => {
  it('limpia el intento si la recarga trajo el build esperado', () => {
    const store = new Map<string, string>([[UPDATE_RELOAD_KEY, updateKey(current)]])
    const storage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
      removeItem: (key: string) => void store.delete(key),
    }
    expect(reconcileReloadAttempt(current, storage)).toBeNull()
    expect(store.get(UPDATE_RELOAD_KEY)).toBeUndefined()
  })

  it('marca el intento como fallido si seguimos en el build viejo', () => {
    const store = new Map<string, string>([[UPDATE_RELOAD_KEY, updateKey(next)]])
    const storage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
      removeItem: (key: string) => void store.delete(key),
    }
    expect(reconcileReloadAttempt(current, storage)).toBe(updateKey(next))
    expect(store.get(UPDATE_FAILED_KEY)).toBe(updateKey(next))
    expect(store.get(UPDATE_RELOAD_KEY)).toBeUndefined()
  })
})
