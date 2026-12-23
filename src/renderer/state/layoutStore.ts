import {
  DEFAULT_LAYOUT,
  type ActivityId,
  type BottomTabId,
  type HideablePanelId,
  type HubSectionId,
  type LayoutConfig,
  type LayoutMode,
  type MaximizablePanelId,
  type ResizablePanelId,
} from '@shared/types'
import { create } from 'zustand'
import { BUILT_IN_MODES, MODE_FORCED_PANELS } from '../layout/modes'
import { clampPanelSize, LAYOUT_STORAGE_KEY, loadLayout } from '../layout/persistence'
import { autoHiddenFor } from '../layout/responsive'
import { writeStorage } from '../services/storage'

type PanelFlags = Record<HideablePanelId, boolean>

const NO_FLAGS: PanelFlags = {
  primarySidebar: false,
  rightSidebar: false,
  bottomPanel: false,
  preview: false,
}

export interface LayoutState {
  /** Persisted. */
  readonly layout: LayoutConfig
  /** Selected entry of the hub list. Session only. */
  readonly hubSection: HubSectionId
  /** Panels hidden because the window is narrow. Session only. */
  readonly autoHidden: Readonly<PanelFlags>
  /** Auto-hidden panels the user asked to see anyway. Session only. */
  readonly forced: Readonly<PanelFlags>

  setViewportWidth(width: number): void
  setPanelSize(panel: ResizablePanelId, size: number): void
  /** Back to the automatic size. */
  resetPanelSize(panel: ResizablePanelId): void
  showPanel(panel: HideablePanelId): void
  hidePanel(panel: HideablePanelId): void
  togglePanel(panel: HideablePanelId): void
  toggleMaximized(panel: MaximizablePanelId): void
  restoreMaximized(): void
  /** Selecting the already active activity hides the primary sidebar. */
  selectActivity(activity: ActivityId): void
  setHubSection(section: HubSectionId): void
  showBottomTab(tab: BottomTabId): void
  /** `custom` applies the saved layout, and does nothing while none is saved. */
  setMode(mode: LayoutMode): void
  saveCustomLayout(): void
  toggleZen(): void
  setTuningOpen(open: boolean): void
  /** Restores the default layout; the saved custom layout is kept. */
  resetLayout(): void
}

/** Whether the panel is wanted and fits; maximizing is not considered. Zen hides every panel. */
export function isPanelShown(state: LayoutState, panel: HideablePanelId): boolean {
  if (state.layout.zen) return false
  return state.layout.visible[panel] && (!state.autoHidden[panel] || state.forced[panel])
}

/** Whether the panel is on screen right now. */
export function isPanelOnScreen(state: LayoutState, panel: HideablePanelId): boolean {
  const { maximized, zen } = state.layout
  if (!zen && maximized !== null && (panel === 'preview' || panel === 'bottomPanel')) {
    return maximized === panel
  }
  return isPanelShown(state, panel)
}

/** Showing anything leaves Zen. */
function shown(state: LayoutState, panel: HideablePanelId): Partial<LayoutState> {
  const { layout } = state
  const coveredByMaximized =
    (panel === 'preview' || panel === 'bottomPanel') && layout.maximized !== panel
  return {
    layout: {
      ...layout,
      zen: false,
      visible: { ...layout.visible, [panel]: true },
      maximized: coveredByMaximized ? null : layout.maximized,
    },
    forced: { ...state.forced, [panel]: state.autoHidden[panel] },
  }
}

function hidden(state: LayoutState, panel: HideablePanelId): Partial<LayoutState> {
  const { layout } = state
  return {
    layout: {
      ...layout,
      visible: { ...layout.visible, [panel]: false },
      maximized: layout.maximized === panel ? null : layout.maximized,
    },
    forced: { ...state.forced, [panel]: false },
  }
}

function withMode(state: LayoutState, mode: LayoutMode): Partial<LayoutState> {
  const { layout } = state
  if (mode === 'zen') return { layout: { ...layout, zen: true } }
  if (mode === 'custom') {
    if (!layout.customLayout) return {}
    return { layout: { ...layout, ...layout.customLayout, zen: false }, forced: NO_FLAGS }
  }
  const panel = MODE_FORCED_PANELS[mode]
  return {
    layout: { ...layout, ...BUILT_IN_MODES[mode], zen: false },
    forced: panel ? { ...NO_FLAGS, [panel]: state.autoHidden[panel] } : NO_FLAGS,
  }
}

export const useLayoutStore = create<LayoutState>()((set) => ({
  layout: loadLayout(),
  hubSection: 'files',
  autoHidden: autoHiddenFor(window.innerWidth),
  forced: NO_FLAGS,

  setViewportWidth: (width) =>
    set((state) => {
      const next = autoHiddenFor(width)
      const panels = Object.keys(next) as HideablePanelId[]
      if (panels.every((panel) => next[panel] === state.autoHidden[panel])) return state
      return { autoHidden: next, forced: NO_FLAGS }
    }),

  setPanelSize: (panel, size) =>
    set(({ layout }) => ({
      layout: { ...layout, sizes: { ...layout.sizes, [panel]: clampPanelSize(panel, size) } },
    })),

  resetPanelSize: (panel) =>
    set(({ layout }) => ({
      layout: { ...layout, sizes: { ...layout.sizes, [panel]: null } },
    })),

  showPanel: (panel) => set((state) => shown(state, panel)),
  hidePanel: (panel) => set((state) => hidden(state, panel)),
  togglePanel: (panel) =>
    set((state) => (isPanelOnScreen(state, panel) ? hidden(state, panel) : shown(state, panel))),

  toggleMaximized: (panel) =>
    set((state) => {
      const { layout } = state
      // The editor already fills Zen.
      if (layout.zen && panel === 'editor') return state
      if (!layout.zen && layout.maximized === panel) {
        return { layout: { ...layout, maximized: null } }
      }
      // Maximizing a hidden panel also brings it back.
      const base = panel === 'editor' ? {} : shown(state, panel)
      return { ...base, layout: { ...(base.layout ?? layout), maximized: panel } }
    }),

  restoreMaximized: () => set(({ layout }) => ({ layout: { ...layout, maximized: null } })),

  selectActivity: (activity) =>
    set((state) => {
      const sidebarOnScreen = isPanelShown(state, 'primarySidebar')
      if (state.layout.activeActivity === activity && sidebarOnScreen) {
        return hidden(state, 'primarySidebar')
      }
      const next = shown(state, 'primarySidebar')
      return { ...next, layout: { ...(next.layout ?? state.layout), activeActivity: activity } }
    }),

  setHubSection: (hubSection) => set({ hubSection }),

  showBottomTab: (tab) =>
    set((state) => {
      const next = shown(state, 'bottomPanel')
      return { ...next, layout: { ...(next.layout ?? state.layout), activeBottomTab: tab } }
    }),

  setMode: (mode) => set((state) => withMode(state, mode)),

  saveCustomLayout: () =>
    set(({ layout }) => {
      const { sizes, visible, maximized } = layout
      return { layout: { ...layout, customLayout: { sizes, visible, maximized } } }
    }),

  toggleZen: () => set(({ layout }) => ({ layout: { ...layout, zen: !layout.zen } })),

  setTuningOpen: (tuningOpen) => set(({ layout }) => ({ layout: { ...layout, tuningOpen } })),

  resetLayout: () =>
    set(({ layout }) => ({
      layout: { ...DEFAULT_LAYOUT, customLayout: layout.customLayout },
      forced: NO_FLAGS,
    })),
}))

useLayoutStore.subscribe((state, previous) => {
  if (state.layout !== previous.layout) {
    writeStorage(LAYOUT_STORAGE_KEY, JSON.stringify(state.layout))
  }
})
