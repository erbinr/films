import { describe, expect, it } from 'vitest'
import { asMainCast, fold, matchPeople, moviesWithPerson } from '@/lib/cast'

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

const member = (tmdb_id: number, name: string, character: string | null = null) => ({ tmdb_id, name, character, profile_url: null, order: 0 })
const films = [
  { id: 'a', year: 2006, main_cast: [member(8784, 'Daniel Craig', 'James Bond'), member(1, 'Eva Green')] },
  { id: 'b', year: 2019, main_cast: [member(8784, 'Daniel Craig', 'Benoit Blanc'), member(2, 'Ana de Armas')] },
  { id: 'c', year: 2001, main_cast: [member(3, 'Penélope Cruz')] },
  { id: 'd', year: 2010, main_cast: null },
]

describe('fold', () => {
  it('ignora tildes y mayúsculas', () => {
    expect(fold('Penélope CRUZ')).toBe('penelope cruz')
  })
})

describe('moviesWithPerson', () => {
  it('devuelve sus películas, la más reciente primero, con su personaje', () => {
    const roles = moviesWithPerson(films, 8784)
    expect(roles.map((role) => role.movie.id)).toEqual(['b', 'a'])
    expect(roles[0].member.character).toBe('Benoit Blanc')
    expect(moviesWithPerson(films, 0)).toEqual([])
  })
})

describe('matchPeople', () => {
  it('encuentra personas por nombre, sin tildes, ordenadas por cuántas películas tienen', () => {
    expect(matchPeople(films, 'craig')).toEqual([{ tmdb_id: 8784, name: 'Daniel Craig', profile_url: null, count: 2 }])
    expect(matchPeople(films, 'penelope').map((person) => person.name)).toEqual(['Penélope Cruz'])
    expect(matchPeople(films, 'da')).toEqual([])
  })
})
