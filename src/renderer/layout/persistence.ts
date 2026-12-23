import {
  BOTTOM_TAB_IDS,
  DEFAULT_LAYOUT,
  FOOTER_ACTIVITY_IDS,
  LAYOUT_VERSION,
  MAIN_ACTIVITY_IDS,
  PANEL_SIZE_LIMITS,
  type ActivityId,
  type LayoutArrangement,
  type LayoutConfig,
  type MaximizablePanelId,
  type PanelSizes,
  type ResizablePanelId,
} from '@shared/types'
import { isRecord, parseJson, readStorage } from '../services/storage'

export const LAYOUT_STORAGE_KEY = 'planeto.layout'
/** Written by version 1 only; removed once the layout has been migrated. */
export const LEGACY_BOTTOM_SIZED_KEY = 'planeto.layout.bottomSized'

/** A stored version 1 size equal to its default was never chosen by the user. */
const V1_DEFAULT_SIZES: Readonly<Record<string, number>> = {
  primarySidebar: 236,
  rightSidebar: 250,
  bottomPanel: 160,
  preview: 0.38,
}

const MAXIMIZABLE: readonly MaximizablePanelId[] = ['editor', 'preview', 'bottomPanel']
const ACTIVITIES: readonly ActivityId[] = [...MAIN_ACTIVITY_IDS, ...FOOTER_ACTIVITY_IDS]

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

/** `null` (automatic) for a value that is not a finite number. */
export function clampPanelSize(panel: ResizablePanelId, value: number): number | null {
  if (!Number.isFinite(value)) return null
  const limits = PANEL_SIZE_LIMITS[panel]
  return clamp(value, limits.min, limits.max)
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.find((entry) => entry === value) ?? fallback
}

function booleanOr<T>(value: unknown, fallback: T): boolean | T {
  return typeof value === 'boolean' ? value : fallback
}

function parseArrangement(data: Record<string, unknown>): LayoutArrangement {
  const sizes = isRecord(data['sizes']) ? data['sizes'] : {}
  const visible = isRecord(data['visible']) ? data['visible'] : {}
  const size = (panel: ResizablePanelId): number | null => {
    const value = sizes[panel]
    return typeof value === 'number' ? clampPanelSize(panel, value) : null
  }
  const parsedSizes: PanelSizes = {
    primarySidebar: size('primarySidebar'),
    rightSidebar: size('rightSidebar'),
    aiFocus: size('aiFocus'),
    bottomPanel: size('bottomPanel'),
    preview: size('preview'),
  }
  const parsedVisible = {
    primarySidebar: booleanOr(visible['primarySidebar'], DEFAULT_LAYOUT.visible.primarySidebar),
    rightSidebar: booleanOr(visible['rightSidebar'], DEFAULT_LAYOUT.visible.rightSidebar),
    bottomPanel: booleanOr(visible['bottomPanel'], DEFAULT_LAYOUT.visible.bottomPanel),
    preview: booleanOr(visible['preview'], DEFAULT_LAYOUT.visible.preview),
  }
  // A hidden panel cannot stay maximized (the editor is never hidden).
  const maximized = MAXIMIZABLE.find((id) => id === data['maximized']) ?? null
  const covered = maximized !== null && maximized !== 'editor' && !parsedVisible[maximized]

  return { sizes: parsedSizes, visible: parsedVisible, maximized: covered ? null : maximized }
}

function parseCurrent(data: Record<string, unknown>): LayoutConfig {
  const custom = data['customLayout']
  return {
    version: LAYOUT_VERSION,
    ...parseArrangement(data),
    activeActivity: oneOf(data['activeActivity'], ACTIVITIES, DEFAULT_LAYOUT.activeActivity),
    activeBottomTab: oneOf(data['activeBottomTab'], BOTTOM_TAB_IDS, DEFAULT_LAYOUT.activeBottomTab),
    zen: booleanOr(data['zen'], false),
    customLayout: isRecord(custom) ? parseArrangement(custom) : null,
    tuningOpen: booleanOr(data['tuningOpen'], null),
  }
}

function migrateV1(data: Record<string, unknown>, bottomSized: boolean): LayoutConfig {
  const stored = isRecord(data['sizes']) ? data['sizes'] : {}
  // Version 1 had no AI Focus width.
  const sizes = Object.fromEntries(
    Object.entries(stored).filter(([panel, value]) => {
      if (panel === 'aiFocus') return false
      if (panel === 'bottomPanel' && !bottomSized) return false
      return V1_DEFAULT_SIZES[panel] !== value
    }),
  )

  const activity = data['activeActivity']
  const visible = isRecord(data['visible']) ? data['visible'] : {}
  return parseCurrent({
    sizes,
    // The AI view moved to the right sidebar, which therefore has to be on.
    visible: activity === 'ai' ? { ...visible, rightSidebar: true } : visible,
    maximized: data['maximized'],
    // The hub was the old default; the AI view is gone.
    activeActivity: activity === 'hub' || activity === 'ai' ? 'explorer' : activity,
    activeBottomTab: data['activeBottomTab'],
  })
}

/**
 * Reads version 2, migrates version 1 and discards anything else; every field is validated on its
 * own. `bottomSized` is the version 1 flag stored next to the layout.
 */
export function parseLayout(raw: string | null, bottomSized: string | null = null): LayoutConfig {
  const data = parseJson(raw)
  if (!isRecord(data)) return DEFAULT_LAYOUT
  if (data['version'] === LAYOUT_VERSION) return parseCurrent(data)
  if (data['version'] === 1) return migrateV1(data, bottomSized === 'true')
  return DEFAULT_LAYOUT
}

/** Reads the stored layout and finishes a version 1 migration. */
export function loadLayout(): LayoutConfig {
  const raw = readStorage(LAYOUT_STORAGE_KEY)
  const bottomSized = readStorage(LEGACY_BOTTOM_SIZED_KEY)
  const layout = parseLayout(raw, bottomSized)
  const data = parseJson(raw)
  if (bottomSized !== null || (isRecord(data) && data['version'] === 1)) {
    try {
      // Saved first: without the flag a version 1 layout would lose the chosen height.
      window.localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(layout))
      window.localStorage.removeItem(LEGACY_BOTTOM_SIZED_KEY)
    } catch {
      // Both entries stay, so the next start migrates again.
    }
  }
  return layout
}
