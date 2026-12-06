import { describe, expect, it } from 'vitest'
import { MAIN_CAST_LIMIT, pickMainCast } from './tmdb'

describe('pickMainCast', () => {
  it('ordena por cartel, se queda con 6 y omite a quien no tenga nombre', () => {
    const picked = pickMainCast([
      { id: 3, name: 'Tercero', character: 'C', order: 2, profile_path: '/c.jpg' },
      { id: 1, name: 'Primero', character: 'A', order: 0, profile_path: '/a.jpg' },
      { id: 99, name: '  ', character: 'X', order: 1 },
      { id: 2, name: 'Segundo', character: '  B  ', order: 1 },
      { id: 4, name: 'Cuarto', order: 3 },
      { id: 5, name: 'Quinto', character: 'E', order: 4, profile_path: null },
      { id: 6, name: 'Sexto', character: 'F', order: 5, profile_path: '/f.jpg' },
      { id: 7, name: 'Séptimo', character: 'G', order: 6 },
    ])
    expect(picked).toHaveLength(MAIN_CAST_LIMIT)
    expect(picked.map((row) => row.name)).toEqual(['Primero', 'Segundo', 'Tercero', 'Cuarto', 'Quinto', 'Sexto'])
    expect(picked[0]).toEqual({
      tmdb_id: 1,
      name: 'Primero',
      character: 'A',
      profile_url: 'https://image.tmdb.org/t/p/w185/a.jpg',
      order: 0,
    })
    expect(picked[1]?.character).toBe('B')
    expect(picked[3]?.character).toBeNull()
    expect(picked[3]?.profile_url).toBeNull()
  })

  it('devuelve lista vacía si no hay créditos', () => {
    expect(pickMainCast(undefined)).toEqual([])
    expect(pickMainCast([])).toEqual([])
  })
})
