import { describe, expect, it } from 'vitest'
import { isZenStroke } from '../../../src/renderer/features/terminal/keys'

function stroke(overrides: Partial<Parameters<typeof isZenStroke>[0]> = {}) {
  return {
    code: 'KeyZ',
    altKey: true,
    shiftKey: true,
    ctrlKey: false,
    metaKey: false,
    getModifierState: () => false,
    ...overrides,
  }
}

describe('isZenStroke', () => {
  it('matches Alt+Shift+Z', () => {
    expect(isZenStroke(stroke())).toBe(true)
  })

  it('leaves other strokes to the shell', () => {
    expect(isZenStroke(stroke({ code: 'KeyX' }))).toBe(false)
    expect(isZenStroke(stroke({ shiftKey: false }))).toBe(false)
    expect(isZenStroke(stroke({ altKey: false }))).toBe(false)
    expect(isZenStroke(stroke({ ctrlKey: true }))).toBe(false)
    expect(isZenStroke(stroke({ metaKey: true }))).toBe(false)
    expect(isZenStroke(stroke({ getModifierState: (key) => key === 'AltGraph' }))).toBe(false)
  })
})
