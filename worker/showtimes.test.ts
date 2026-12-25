import { describe, expect, it } from 'vitest'
import response from './fixtures/showtimes.json'
import { parseShowtimes, resolveDate, showtimesUrl, titleLikeness } from './showtimes'
import { pickBillHit } from './tmdb'

const TODAY = '2026-12-25'

// Respuesta real de SerpApi del 25-12-2026, reducida a lo que se usa.
describe('parseShowtimes', () => {
  const showings = parseShowtimes(response, TODAY)
  const timesOf = (title: string, date: string) =>
    showings.find((item) => item.title === title)?.sessions.filter((session) => session.date === date).map((session) => session.time)

  it('lee cada día con sus horas, con los cambios de un solo día', () => {
    expect(timesOf('Duna: Parte Três', '2026-12-28')).toEqual(['14:30', '18:00', '21:20'])
    expect(timesOf('Duna: Parte Três', '2026-12-29')).toEqual(['18:10', '21:20'])
    expect(timesOf('The Hunger Games: Amanhecer na Ceifa', '2026-12-26')).toEqual([])
    expect(timesOf('The Hunger Games: Amanhecer na Ceifa', '2026-12-27')).toEqual(['20:50'])
  })

  it('cubre del 26 al 30 y nada para hoy, día de Navidad', () => {
    const days = [...new Set(showings.flatMap((item) => item.sessions.map((session) => session.date)))].sort()
    expect(days).toEqual(['2026-12-26', '2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30'])
    expect(showings).toHaveLength(11)
  })

  it('rechaza errores, otro cine y respuestas sin funciones', () => {
    expect(() => parseShowtimes({ error: 'Your account has run out of searches.' }, TODAY)).toThrow('run out of searches')
    expect(() => parseShowtimes({ ...response, knowledge_graph: { title: 'Cineplace' }, search_information: {} }, TODAY)).toThrow('no es de Forum Madeira')
    expect(() => parseShowtimes({ ...response, showtimes: undefined }, TODAY)).toThrow('no trae funciones')
  })
})

describe('resolveDate', () => {
  it('entiende hoy, mañana, el día de la semana y el cambio de año', () => {
    expect(resolveDate('Hoje', null, TODAY)).toBe('2026-12-25')
    expect(resolveDate('Amanhã', null, '2026-12-31')).toBe('2027-01-01')
    expect(resolveDate('terça', '29/12', TODAY)).toBe('2026-12-29')
    expect(resolveDate('sábado', '02/01', '2026-12-30')).toBe('2027-01-02')
    expect(resolveDate('segunda-feira', null, TODAY)).toBe('2026-12-28')
    expect(resolveDate('em breve', null, TODAY)).toBeNull()
  })
})

describe('títulos', () => {
  it('acepta variantes del mismo título y separa entregas', () => {
    expect(titleLikeness('Vingadores: Doomsday', 'Vingadores - Doomsday')).toBe(1)
    expect(titleLikeness('Hexe: O Reino da Magia', 'Hexe - O Reino da Magia (VP)')).toBe(1)
    expect(titleLikeness('Duna: Parte Três', 'Duna: Parte Dois')).toBeLessThan(0.8)
  })

  it('en TMDB elige el estreno reciente cuando dos películas se llaman igual', () => {
    const results = [
      { id: 1, title: 'Vaiana', original_title: 'Moana', release_date: '2016-11-23' },
      { id: 2, title: 'Vaiana', original_title: 'Moana', release_date: '2026-07-08' },
      { id: 3, title: 'Vaiana', original_title: 'Moana', release_date: '2029-01-01' },
    ]
    expect(pickBillHit(results, 'Vaiana', TODAY)?.id).toBe(2)
    expect(pickBillHit([{ id: 4, title: 'Outra coisa', release_date: '2026-12-01' }], 'Vaiana', TODAY)).toBeNull()
  })
})

it('la búsqueda es la que se probó', () => {
  const url = new URL(showtimesUrl('clave'))
  expect(url.searchParams.get('q')).toBe('Cinemas NOS Forum Madeira Funchal sessões')
  expect(url.searchParams.get('location')).toBe('Funchal,Madeira,Portugal')
})
