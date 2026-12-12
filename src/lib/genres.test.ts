import { describe, expect, it } from 'vitest'
import { genreLabel } from './genres'

describe('genreLabel', () => {
  it('pasa a español latino lo que viene de España y deja el resto', () => {
    expect(genreLabel('Suspense')).toBe('Suspenso')
    expect(genreLabel('Drama')).toBe('Drama')
  })
})
