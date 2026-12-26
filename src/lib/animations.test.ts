import { describe, expect, it } from 'vitest'
import { parseAnimations } from './animations'

describe('parseAnimations', () => {
  it('empiezan encendidas y solo se apaga la que se quitó', () => {
    expect(parseAnimations(null)).toEqual({ santa: true, fireworks: true })
    expect(parseAnimations('{"santa":false}')).toEqual({ santa: false, fireworks: true })
    expect(parseAnimations('{"santa":true,"fireworks":false}')).toEqual({ santa: true, fireworks: false })
  })

  it('con algo ilegible guardado, siguen encendidas', () => {
    for (const raw of ['{', 'null', '3']) expect(parseAnimations(raw)).toEqual({ santa: true, fireworks: true })
  })
})
