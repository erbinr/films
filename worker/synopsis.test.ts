import { describe, expect, it } from 'vitest'
import { pickSynopsis } from './synopsis'

describe('pickSynopsis', () => {
  it('prefiere el catálogo, luego español, portugués, inglés y NOS', () => {
    expect(pickSynopsis({ catalog: ' En sala ', es: 'ES', pt: 'PT', en: 'EN', nos: 'NOS' })).toEqual({
      overview: 'En sala',
      source: 'catalog',
    })
    expect(pickSynopsis({ catalog: '  ', es: '', pt: 'Em português', en: 'EN', nos: 'NOS' })).toEqual({
      overview: 'Em português',
      source: 'tmdb-pt',
    })
    expect(pickSynopsis({ catalog: null, es: null, pt: null, en: null, nos: 'Da NOS' })).toEqual({
      overview: 'Da NOS',
      source: 'nos',
    })
    expect(pickSynopsis({ catalog: null, es: null, pt: null, en: null, nos: null }).source).toBe('none')
  })
})