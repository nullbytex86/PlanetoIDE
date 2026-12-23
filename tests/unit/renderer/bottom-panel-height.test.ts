import { describe, expect, it } from 'vitest'
import { autoPanelSize, previewShareRange } from '../../../src/renderer/layout/autoSize'

describe('automatic bottom panel height', () => {
  it.each([
    [600, 150],
    [768, 169],
    [1080, 238],
    [1440, 317],
    [2160, 320],
  ])('window height %i gives %i px', (height, expected) => {
    expect(autoPanelSize('bottomPanel', { width: 1920, height })).toBe(expected)
  })
})

describe('automatic widths', () => {
  it.each([
    [1366, 280, 340, 437],
    [1439, 280, 340, 460],
    [1440, 316, 412, 461],
    [1920, 316, 412, 614],
    [2559, 316, 412, 800],
    [2560, 336, 440, 800],
    [1024, 280, 340, 420],
  ])('window width %i', (width, primary, right, aiFocus) => {
    const viewport = { width, height: 1080 }
    expect(autoPanelSize('primarySidebar', viewport)).toBe(primary)
    expect(autoPanelSize('rightSidebar', viewport)).toBe(right)
    expect(autoPanelSize('aiFocus', viewport)).toBe(aiFocus)
    expect(autoPanelSize('preview', viewport)).toBe(0.5)
  })
})

describe('previewShareRange', () => {
  it('keeps the minimum widths of editor and preview', () => {
    expect(previewShareRange(0)).toEqual({ min: 0.2, max: 0.8 })
    expect(previewShareRange(3008)).toEqual({ min: 0.2, max: 0.8 })
    expect(previewShareRange(808)).toEqual({ min: 0.35, max: 0.6 })
  })

  it('splits in proportion when both minimums cannot fit', () => {
    const { min, max } = previewShareRange(500)
    expect(min).toBe(max)
    expect(min).toBeCloseTo(280 / 600)
  })
})
