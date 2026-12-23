import { describe, expect, it } from 'vitest'
import {
  isSavedCustomLayout,
  layoutModeOf,
  BUILT_IN_MODES,
} from '../../../src/renderer/layout/modes'
import { clampPanelSize, parseLayout } from '../../../src/renderer/layout/persistence'
import { autoHiddenFor } from '../../../src/renderer/layout/responsive'
import { DEFAULT_LAYOUT, PANEL_SIZE_LIMITS, type LayoutConfig } from '../../../src/shared/types'

const custom: LayoutConfig = {
  version: 2,
  sizes: {
    primarySidebar: 300,
    rightSidebar: 320,
    aiFocus: 700,
    bottomPanel: null,
    preview: 0.6,
  },
  visible: { primarySidebar: false, rightSidebar: true, bottomPanel: false, preview: true },
  maximized: 'preview',
  activeActivity: 'settings',
  activeBottomTab: 'problems',
  zen: true,
  customLayout: {
    sizes: { ...DEFAULT_LAYOUT.sizes, rightSidebar: 500 },
    visible: { primarySidebar: true, rightSidebar: false, bottomPanel: false, preview: true },
    maximized: null,
  },
  tuningOpen: false,
}

/** A version 1 layout with the old default sizes. */
const v1 = {
  version: 1,
  sizes: { primarySidebar: 236, rightSidebar: 250, bottomPanel: 160, preview: 0.38 },
  visible: { primarySidebar: true, rightSidebar: true, bottomPanel: true, preview: true },
  maximized: null,
  activeActivity: 'search',
  activeBottomTab: 'terminal',
}

const migrate = (changes: object, bottomSized: string | null = null) =>
  parseLayout(JSON.stringify({ ...v1, ...changes }), bottomSized)

describe('parseLayout', () => {
  it('round-trips a valid layout', () => {
    expect(parseLayout(JSON.stringify(custom))).toEqual(custom)
  })

  it.each([null, '', 'not json', '{', '[]', '"text"', '42', 'null', '{}'])(
    'falls back to the default for %j',
    (raw) => {
      expect(parseLayout(raw)).toEqual(DEFAULT_LAYOUT)
    },
  )

  it.each([0, 3, '2', null])('discards version %j', (version) => {
    expect(parseLayout(JSON.stringify({ ...custom, version }))).toEqual(DEFAULT_LAYOUT)
  })

  it('validates every field on its own', () => {
    const parsed = parseLayout(
      JSON.stringify({
        version: 2,
        sizes: { primarySidebar: 99999, rightSidebar: -5, bottomPanel: '200' },
        visible: { primarySidebar: 'no', preview: false },
        maximized: 'rightSidebar',
        activeActivity: 'ai',
        activeBottomTab: 'ai-logs',
        zen: 'yes',
        customLayout: 'x',
        tuningOpen: 1,
      }),
    )
    expect(parsed).toEqual({
      ...DEFAULT_LAYOUT,
      sizes: {
        ...DEFAULT_LAYOUT.sizes,
        primarySidebar: PANEL_SIZE_LIMITS.primarySidebar.max,
        rightSidebar: PANEL_SIZE_LIMITS.rightSidebar.min,
      },
      visible: { ...DEFAULT_LAYOUT.visible, preview: false },
      activeBottomTab: 'ai-logs',
    })
  })

  it('tolerates sections of the wrong type', () => {
    const raw = JSON.stringify({ version: 2, sizes: [1], visible: 'x' })
    expect(parseLayout(raw)).toEqual(DEFAULT_LAYOUT)
  })

  it('does not keep a hidden panel maximized', () => {
    const raw = JSON.stringify({ ...custom, visible: { preview: false } })
    expect(parseLayout(raw).maximized).toBeNull()
  })
})

describe('version 1 migration', () => {
  it('turns the old default sizes into automatic ones', () => {
    expect(migrate({}, 'true').sizes).toEqual(DEFAULT_LAYOUT.sizes)
  })

  it('keeps chosen sizes, clamped to the new limits', () => {
    const sizes = { primarySidebar: 180, rightSidebar: 300, bottomPanel: 9999, preview: 0.5 }
    expect(migrate({ sizes }, 'true').sizes).toEqual({
      primarySidebar: 200,
      rightSidebar: 300,
      aiFocus: null,
      bottomPanel: 720,
      preview: 0.5,
    })
  })

  it.each([null, 'false'])('drops the bottom height when the flag is %j', (flag) => {
    const parsed = migrate({ sizes: { ...v1.sizes, bottomPanel: 240 } }, flag)
    expect(parsed.sizes.bottomPanel).toBeNull()
  })

  it('keeps the bottom height chosen by the user', () => {
    const parsed = migrate({ sizes: { ...v1.sizes, bottomPanel: 240 } }, 'true')
    expect(parsed.sizes.bottomPanel).toBe(240)
  })

  it('moves the old default activity to the Explorer', () => {
    const hidden = { ...v1.visible, rightSidebar: false }
    const parsed = migrate({ activeActivity: 'hub', visible: hidden })
    expect(parsed.activeActivity).toBe('explorer')
    expect(parsed.visible.rightSidebar).toBe(false)
  })

  it('moves the AI view to the right sidebar', () => {
    const hidden = { ...v1.visible, rightSidebar: false }
    const parsed = migrate({ activeActivity: 'ai', visible: hidden })
    expect(parsed.activeActivity).toBe('explorer')
    expect(parsed.visible.rightSidebar).toBe(true)
  })

  it('keeps visibility, maximized and tabs, and adds the new fields', () => {
    const visible = { ...v1.visible, primarySidebar: false }
    const parsed = migrate({ visible, maximized: 'editor', activeBottomTab: 'output' })
    expect(parsed).toMatchObject({
      version: 2,
      visible,
      maximized: 'editor',
      activeActivity: 'search',
      activeBottomTab: 'output',
      zen: false,
      customLayout: null,
      tuningOpen: null,
    })
  })
})

describe('layoutModeOf', () => {
  it.each(['split', 'code', 'preview', 'ai'] as const)('recognises %s', (mode) => {
    expect(layoutModeOf({ ...DEFAULT_LAYOUT, ...BUILT_IN_MODES[mode] })).toBe(mode)
  })

  it('reports Zen over any arrangement and custom for the rest', () => {
    expect(layoutModeOf({ ...DEFAULT_LAYOUT, zen: true })).toBe('zen')
    expect(layoutModeOf({ ...DEFAULT_LAYOUT, maximized: 'editor' })).toBe('custom')
  })

  it('tells a saved custom layout from an unsaved one', () => {
    const arrangement = { ...DEFAULT_LAYOUT, maximized: 'editor' as const }
    expect(isSavedCustomLayout(arrangement)).toBe(false)
    expect(isSavedCustomLayout({ ...arrangement, customLayout: arrangement })).toBe(true)
  })
})

describe('clampPanelSize', () => {
  it('clamps to the limits and treats non-finite values as automatic', () => {
    expect(clampPanelSize('preview', 1)).toBe(0.8)
    expect(clampPanelSize('preview', 0)).toBe(0.2)
    expect(clampPanelSize('bottomPanel', 200)).toBe(200)
    expect(clampPanelSize('aiFocus', 2000)).toBe(960)
    expect(clampPanelSize('bottomPanel', Number.NaN)).toBeNull()
    expect(clampPanelSize('bottomPanel', Number.POSITIVE_INFINITY)).toBeNull()
  })
})

describe('autoHiddenFor', () => {
  it.each([
    [1920, false, false, false],
    [1280, false, false, false],
    [1279, true, false, false],
    [1024, true, false, false],
    [1023, true, true, false],
    [900, true, true, false],
    [899, true, true, true],
  ])('at %ipx', (width, rightSidebar, primarySidebar, preview) => {
    expect(autoHiddenFor(width)).toEqual({
      rightSidebar,
      primarySidebar,
      preview,
      bottomPanel: false,
    })
  })
})
