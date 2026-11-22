import { describe, expect, it } from 'vitest'
import { isImdbId, parseImdbDatasetRatings, parseImdbRating, parseImdbRatingText } from './imdb'

describe('isImdbId', () => {
  it('acepta ids de IMDb', () => {
    expect(isImdbId('tt38773219')).toBe(true)
    expect(isImdbId('tt0111161')).toBe(true)
    expect(isImdbId('38773219')).toBe(false)
  })
})

describe('parseImdbRating', () => {
  it('lee aggregateRating del JSON-LD', () => {
    const html = `<html><script type="application/ld+json">{"@type":"Movie","name":"Ebenezer","aggregateRating":{"@type":"AggregateRating","ratingValue":7.2,"bestRating":10,"ratingCount":12513}}</script></html>`
    expect(parseImdbRating(html)).toBe(7.2)
  })

  it('no confunde el Metascore con la nota de IMDb', () => {
    const text = `Title: Ebenezer (2026) ⭐ 7.2 | Adventure, Comedy, Drama
[7.2/10 13K](https://www.imdb.com/title/tt38773219/ratings/?ref_=tt)
*   [46 Metascore](https://www.imdb.com/title/tt38773219/criticreviews/?ref_=tt)
A later review says 8/10.`
    expect(parseImdbRating(text)).toBe(7.2)
    expect(parseImdbRatingText(text)).toBe(7.2)
  })

  it('devuelve vacío si no hay nota', () => {
    expect(parseImdbRating('Title: Upcoming Film (2027)')).toBeNull()
  })
})

describe('parseImdbDatasetRatings', () => {
  it('guarda las notas del dataset oficial y omite las que no hay', () => {
    const scores = parseImdbDatasetRatings([
      { imdbId: 'tt38773219', rating: 7.2, votes: 11009 },
      { imdbId: 'tt21357150', rating: null, votes: null },
      { imdbId: 'nope', rating: 9 },
    ])
    expect(scores.get('tt38773219')).toBe(7.2)
    expect(scores.has('tt21357150')).toBe(false)
    expect(scores.has('nope')).toBe(false)
  })
})
