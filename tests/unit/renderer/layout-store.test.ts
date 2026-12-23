import { afterEach, describe, expect, it, vi } from 'vitest'
import { layoutModeOf } from '../../../src/renderer/layout/modes'
import type { LayoutState } from '../../../src/renderer/state/layoutStore'
import { DEFAULT_LAYOUT } from '../../../src/shared/types'

const KEY = 'planeto.layout'

/** A fresh store per test: it reads `window` when the module is first evaluated. */
async function load({
  width = 1600,
  stored,
  bottomSized,
  broken = false,
}: { width?: number; stored?: string; bottomSized?: string; broken?: boolean } = {}) {
  const data = new Map<string, string>()
  if (stored !== undefined) data.set(KEY, stored)
  if (bottomSized !== undefined) data.set('planeto.layout.bottomSized', bottomSized)
  const fail = () => {
    throw new Error('storage unavailable')
  }
  vi.stubGlobal('window', {
    innerWidth: width,
    localStorage: {
      getItem: broken ? fail : (key: string) => data.get(key) ?? null,
      setItem: broken ? fail : (key: string, value: string) => void data.set(key, value),
      removeItem: broken ? fail : (key: string) => void data.delete(key),
    },
  })
  vi.resetModules()
  const module = await import('../../../src/renderer/state/layoutStore')
  const state = () => module.useLayoutStore.getState()
  const saved = (): unknown => JSON.parse(data.get(KEY) ?? 'null')
  return { ...module, state, saved, data }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('layoutStore', () => {
  it('starts from the stored layout', async () => {
    const stored = JSON.stringify({ ...DEFAULT_LAYOUT, activeBottomTab: 'output' })
    const { state } = await load({ stored })
    expect(state().layout.activeBottomTab).toBe('output')
  })

  it('keeps working when storage throws', async () => {
    const { state } = await load({ broken: true })
    expect(state().layout).toEqual(DEFAULT_LAYOUT)
    state().hidePanel('preview')
    expect(state().layout.visible.preview).toBe(false)
  })

  it('persists layout changes but not session state', async () => {
    const { state, saved, data } = await load()
    state().setHubSection('triggers')
    expect(data.has(KEY)).toBe(false)
    state().setPanelSize('primarySidebar', 300)
    expect(saved()).toMatchObject({ sizes: { primarySidebar: 300 } })
    expect(saved()).not.toHaveProperty('hubSection')
  })

  it('clamps and resets sizes', async () => {
    const { state } = await load()
    state().setPanelSize('rightSidebar', 10_000)
    expect(state().layout.sizes.rightSidebar).toBe(640)
    state().resetPanelSize('rightSidebar')
    expect(state().layout.sizes.rightSidebar).toBeNull()
  })

  it('toggles a panel and keeps its size', async () => {
    const { state, isPanelOnScreen } = await load()
    state().showPanel('bottomPanel')
    state().setPanelSize('bottomPanel', 240)
    state().togglePanel('bottomPanel')
    expect(isPanelOnScreen(state(), 'bottomPanel')).toBe(false)
    state().togglePanel('bottomPanel')
    expect(isPanelOnScreen(state(), 'bottomPanel')).toBe(true)
    expect(state().layout.sizes.bottomPanel).toBe(240)
  })

  it('maximizes and restores without changing sizes or visibility', async () => {
    const { state, isPanelOnScreen } = await load()
    state().toggleMaximized('editor')
    expect(isPanelOnScreen(state(), 'preview')).toBe(false)
    expect(isPanelOnScreen(state(), 'bottomPanel')).toBe(false)
    expect(isPanelOnScreen(state(), 'primarySidebar')).toBe(true)
    state().restoreMaximized()
    expect(state().layout).toEqual(DEFAULT_LAYOUT)
    state().showPanel('preview')
    const shown = state().layout
    state().toggleMaximized('preview')
    state().toggleMaximized('preview')
    expect(state().layout).toEqual(shown)
  })

  it('shows a hidden panel when maximizing it', async () => {
    const { state } = await load()
    state().hidePanel('bottomPanel')
    state().toggleMaximized('bottomPanel')
    expect(state().layout.visible.bottomPanel).toBe(true)
    expect(state().layout.maximized).toBe('bottomPanel')
  })

  it('leaves maximized mode when a covered panel is shown or the maximized one hidden', async () => {
    const { state } = await load()
    state().toggleMaximized('editor')
    state().showBottomTab('problems')
    expect(state().layout).toMatchObject({ maximized: null, activeBottomTab: 'problems' })
    state().toggleMaximized('preview')
    state().hidePanel('preview')
    expect(state().layout.maximized).toBeNull()
  })

  it('selects activities and hides the sidebar on the second selection', async () => {
    const { state } = await load()
    state().selectActivity('search')
    expect(state().layout.activeActivity).toBe('search')
    state().selectActivity('search')
    expect(state().layout.visible.primarySidebar).toBe(false)
    state().selectActivity('search')
    expect(state().layout.visible.primarySidebar).toBe(true)
  })

  it('auto-hides on narrow windows without changing the saved layout', async () => {
    const { state, isPanelShown, data } = await load()
    state().setViewportWidth(1000)
    expect(isPanelShown(state(), 'rightSidebar')).toBe(false)
    expect(isPanelShown(state(), 'primarySidebar')).toBe(false)
    expect(state().layout).toEqual(DEFAULT_LAYOUT)
    expect(data.has(KEY)).toBe(false)
    state().setViewportWidth(1600)
    expect(isPanelShown(state(), 'rightSidebar')).toBe(true)
  })

  it('lets the user force an auto-hidden panel until the breakpoint changes', async () => {
    const { state, isPanelShown } = await load({ width: 1100 })
    state().togglePanel('rightSidebar')
    expect(isPanelShown(state(), 'rightSidebar')).toBe(true)
    state().setViewportWidth(1090)
    expect(isPanelShown(state(), 'rightSidebar')).toBe(true)
    state().setViewportWidth(1000)
    expect(isPanelShown(state(), 'rightSidebar')).toBe(false)
  })

  it('resets the whole layout', async () => {
    const { state, saved } = await load()
    state().hidePanel('preview')
    state().setPanelSize('primarySidebar', 400)
    state().resetLayout()
    expect(state().layout).toEqual(DEFAULT_LAYOUT)
    expect(saved()).toEqual(DEFAULT_LAYOUT)
  })
  it('keeps the custom layout when resetting', async () => {
    const { state } = await load()
    state().hidePanel('preview')
    state().saveCustomLayout()
    const saved = state().layout.customLayout
    state().resetLayout()
    expect(state().layout).toEqual({ ...DEFAULT_LAYOUT, customLayout: saved })
  })

  it('migrates a version 1 layout once and removes the old flag', async () => {
    const stored = JSON.stringify({ version: 1, sizes: { bottomPanel: 240 } })
    const { state, saved, data } = await load({ stored, bottomSized: 'true' })
    expect(state().layout.sizes.bottomPanel).toBe(240)
    expect(saved()).toMatchObject({ version: 2, sizes: { bottomPanel: 240 } })
    expect(data.has('planeto.layout.bottomSized')).toBe(false)
  })
})

describe('layout modes', () => {
  it('switches modes, keeping the sizes', async () => {
    const { state } = await load()
    state().setPanelSize('primarySidebar', 300)
    for (const mode of ['code', 'preview', 'ai', 'split'] as const) {
      state().setMode(mode)
      expect(layoutModeOf(state().layout)).toBe(mode)
      expect(state().layout.sizes.primarySidebar).toBe(300)
    }
  })

  it('ignores Custom until a layout is saved, then restores it', async () => {
    const { state } = await load()
    state().setMode('custom')
    expect(state().layout).toEqual(DEFAULT_LAYOUT)
    state().hidePanel('rightSidebar')
    state().setPanelSize('primarySidebar', 320)
    state().saveCustomLayout()
    state().setMode('preview')
    state().resetPanelSize('primarySidebar')
    state().setMode('custom')
    expect(state().layout.visible.rightSidebar).toBe(false)
    expect(state().layout.maximized).toBeNull()
    expect(state().layout.sizes.primarySidebar).toBe(320)
  })

  it('shows the panel a mode exists for in a narrow window', async () => {
    const { state, isPanelShown } = await load({ width: 1100 })
    state().setMode('ai')
    expect(isPanelShown(state(), 'rightSidebar')).toBe(true)
    state().setMode('split')
    expect(isPanelShown(state(), 'rightSidebar')).toBe(false)
  })

  it('enters and leaves Zen without changing the arrangement', async () => {
    const { state, saved, isPanelOnScreen } = await load()
    state().toggleMaximized('preview')
    const before = state().layout
    state().toggleZen()
    expect(layoutModeOf(state().layout)).toBe('zen')
    for (const panel of ['primarySidebar', 'rightSidebar', 'bottomPanel', 'preview'] as const) {
      expect(isPanelOnScreen(state(), panel)).toBe(false)
    }
    expect(saved()).toMatchObject({ zen: true })
    state().toggleZen()
    expect(state().layout).toEqual(before)
  })

  it.each([
    [
      'showBottomTab',
      (store: LayoutState) => store.showBottomTab('terminal'),
      { bottomPanel: true },
    ],
    ['togglePanel', (store: LayoutState) => store.togglePanel('preview'), { preview: true }],
    ['selectActivity', (store: LayoutState) => store.selectActivity('explorer'), {}],
    [
      'toggleMaximized',
      (store: LayoutState) => store.toggleMaximized('bottomPanel'),
      { bottomPanel: true },
    ],
  ])('leaves Zen when %s shows a hidden area', async (_name, run, revealed) => {
    const { state } = await load()
    state().setMode('zen')
    run(state())
    expect(state().layout.zen).toBe(false)
    expect(state().layout.visible).toEqual({ ...DEFAULT_LAYOUT.visible, ...revealed })
  })

  it('remembers whether the tuning section is open', async () => {
    const { state, saved } = await load()
    state().setTuningOpen(false)
    expect(saved()).toMatchObject({ tuningOpen: false })
  })
})
