import { describe, expect, it } from 'vitest'
import { displayTitles } from '@/lib/titles'

describe('displayTitles', () => {
  it('con original en inglés muestra ES y PT, y esconde el inglés repetido', () => {
    const titles = displayTitles({
      title: 'Dune: Part Two',
      original_title: 'Dune: Part Two',
      original_language: 'en',
      title_es: 'Dune: Parte dos',
      title_pt: 'Duna: Parte Dois',
      title_en: 'Dune: Part Two',
    })
    expect(titles.primary).toBe('Dune: Part Two')
    expect(titles.secondary).toEqual([
      { label: 'ES', text: 'Dune: Parte dos' },
      { label: 'PT', text: 'Duna: Parte Dois' },
    ])
  })

  it('con original en español muestra PT y EN', () => {
    const titles = displayTitles({
      title: 'El secreto de sus ojos',
      original_title: 'El secreto de sus ojos',
      original_language: 'es',
      title_es: 'El secreto de sus ojos',
      title_pt: 'O segredo dos seus olhos',
      title_en: 'The Secret in Their Eyes',
    })
    expect(titles.secondary.map((line) => line.label)).toEqual(['PT', 'EN'])
  })

  it('si el original no usa letras latinas, arriba va el título en español', () => {
    const titles = displayTitles({
      title: '기생충',
      original_title: '기생충',
      original_language: 'ko',
      title_es: 'Parásitos',
      title_pt: 'Parasita',
      title_en: 'Parasite',
    })
    expect(titles.primary).toBe('Parásitos')
    expect(titles.secondary).toEqual([
      { label: 'KO', text: '기생충' },
      { label: 'EN', text: 'Parasite' },
    ])
  })

  it('RRR se lee, y sin traducción legible se queda el original', () => {
    const rrr = { title: 'రౌద్రం రణం రుధిరం', original_title: 'రౌద్రం రణం రుధిరం', original_language: 'te', title_es: 'RRR', title_pt: null, title_en: 'RRR' }
    expect(displayTitles(rrr)).toEqual({ primary: 'RRR', secondary: [{ label: 'TE', text: rrr.title }] })
    expect(displayTitles({ ...rrr, title_es: null, title_en: null }).primary).toBe(rrr.title)
    expect(displayTitles({ ...rrr, title: '1917', original_title: '1917' }).primary).toBe('1917')
  })

  it('no repite un título secundario igual a otro', () => {
    const titles = displayTitles({
      title: 'F1',
      original_title: 'F1',
      original_language: 'en',
      title_es: 'F1',
      title_pt: 'f1',
      title_en: 'F1',
    })
    expect(titles.secondary).toEqual([])
  })
})
