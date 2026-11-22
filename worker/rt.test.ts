import { describe, expect, it } from 'vitest'
import { normalizeRtSlug, parseRtTomatometer, parseWikidataRtSlug } from './rt'

describe('parseRtTomatometer', () => {
  it('lee el Tomatometer del JSON-LD, no el Popcornmeter', () => {
    const html = `<html><script type="application/ld+json">{"@type":"Movie","name":"Ebenezer (2026)","aggregateRating":{"@type":"AggregateRating","name":"Tomatometer","ratingCount":156,"ratingValue":"54","bestRating":"100"}}</script>
{"audienceScore":{"scorePercent":"90%","title":"Popcornmeter"},"criticsScore":{"scorePercent":"54%","title":"Tomatometer"}}`
    expect(parseRtTomatometer(html)).toBe(54)
  })

  it('acepta criticsScore si no hay JSON-LD', () => {
    const html = `{"audienceScore":{"scorePercent":"95%","title":"Popcornmeter"},"criticsScore":{"certified":true,"scorePercent":"97%","title":"Tomatometer"}}`
    expect(parseRtTomatometer(html)).toBe(97)
  })
})

describe('parseWikidataRtSlug', () => {
  it('acepta el P1258 en forma de slug o de URL', () => {
    expect(parseWikidataRtSlug({ results: { bindings: [{ rt: { value: 'm/ebenezer_a_christmas_carol' } }] } })).toBe(
      'm/ebenezer_a_christmas_carol',
    )
    expect(normalizeRtSlug('https://www.rottentomatoes.com/m/the_cat_in_the_hat')).toBe('m/the_cat_in_the_hat')
    expect(normalizeRtSlug('search?q=ebenezer')).toBeNull()
  })
})
