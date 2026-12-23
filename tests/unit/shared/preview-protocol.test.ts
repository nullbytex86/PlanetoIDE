import { describe, expect, it } from 'vitest'
import {
  buildPreviewUrl,
  isPreviewablePage,
  PREVIEW_ORIGIN,
} from '../../../src/shared/preview-protocol'

describe('buildPreviewUrl', () => {
  it('encodes every segment, so a file name cannot change the query, fragment or host', () => {
    expect(buildPreviewUrl('docs/a b#?%.html', 3)).toBe(
      `${PREVIEW_ORIGIN}/docs/a%20b%23%3F%25.html?v=3`,
    )
  })

  it('differs between revisions, so the frame loads the page again', () => {
    expect(buildPreviewUrl('index.html', 1)).not.toBe(buildPreviewUrl('index.html', 2))
  })
})

describe('isPreviewablePage', () => {
  it('accepts HTML pages only', () => {
    expect(['a.html', 'dir/B.HTM'].every(isPreviewablePage)).toBe(true)
    expect(['a.js', 'html', 'a.html.exe', '.env'].some(isPreviewablePage)).toBe(false)
  })
})
