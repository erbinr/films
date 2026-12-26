import { describe, expect, it } from 'vitest'
import { speechSeconds, speechWords, spokenWords } from './speech'

describe('Filmy al hablar', () => {
  const text = 'Para esta noche, algo que atrape.'

  it('parte el texto sin perder nada', () => {
    expect(speechWords(text)).toHaveLength(6)
    expect(speechWords(text).join('')).toBe(text)
    expect(speechWords('')).toEqual([])
  })

  it('va palabra a palabra hasta decirlo todo', () => {
    expect(spokenWords(text, 0)).toBe(0)
    expect(spokenWords(text, 0.1)).toBe(2)
    expect(spokenWords(text, speechSeconds(text))).toBe(6)
    expect(spokenWords('', 0)).toBe(0)
  })

  it('un texto largo no pasa de cuatro segundos', () => {
    const long = 'palabra '.repeat(300)
    expect(speechSeconds(long)).toBe(4)
    expect(spokenWords(long, 4)).toBe(300)
  })
})
