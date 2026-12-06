import { describe, expect, it } from 'vitest'
import { asMainCast } from '@/lib/cast'

describe('asMainCast', () => {
  it('acepta el JSON guardado y descarta entradas rotas', () => {
    expect(asMainCast(null)).toBeNull()
    expect(asMainCast('no')).toBeNull()
    expect(
      asMainCast([
        { tmdb_id: 1, name: '  Ana  ', character: ' Laura ', profile_url: 'https://example.com/a.jpg', order: 0 },
        { name: '' },
        { name: 'Beto', character: '  ', profile_url: '  ', order: 2 },
      ]),
    ).toEqual([
      { tmdb_id: 1, name: 'Ana', character: 'Laura', profile_url: 'https://example.com/a.jpg', order: 0 },
      { tmdb_id: 0, name: 'Beto', character: null, profile_url: null, order: 2 },
    ])
  })
})
