/** Layout modes are derived from the arrangement, so they cannot drift from it (D-043). */
import type {
  HideablePanelId,
  LayoutArrangement,
  LayoutConfig,
  LayoutMode,
  MaximizablePanelId,
} from '@shared/types'

/** Modes defined by the app; `zen` is a flag and `custom` is the user's saved slot. */
export type BuiltInMode = Exclude<LayoutMode, 'zen' | 'custom'>

export type ModeArrangement = Pick<LayoutArrangement, 'visible' | 'maximized'>

function arrangement(
  primarySidebar: boolean,
  rightSidebar: boolean,
  bottomPanel: boolean,
  preview: boolean,
  maximized: MaximizablePanelId | null = null,
): ModeArrangement {
  return { visible: { primarySidebar, rightSidebar, bottomPanel, preview }, maximized }
}

export const BUILT_IN_MODES: Readonly<Record<BuiltInMode, ModeArrangement>> = {
  split: arrangement(true, true, false, false),
  code: arrangement(true, false, true, false),
  preview: arrangement(false, false, false, true, 'preview'),
  ai: arrangement(false, true, false, false),
}

/** Panels a mode exists for: choosing it shows them even in a narrow window. */
export const MODE_FORCED_PANELS: Readonly<Partial<Record<BuiltInMode, HideablePanelId>>> = {
  preview: 'preview',
  ai: 'rightSidebar',
}

function matches(a: ModeArrangement, b: ModeArrangement): boolean {
  return (
    a.maximized === b.maximized &&
    a.visible.primarySidebar === b.visible.primarySidebar &&
    a.visible.rightSidebar === b.visible.rightSidebar &&
    a.visible.bottomPanel === b.visible.bottomPanel &&
    a.visible.preview === b.visible.preview
  )
}

/** A built-in pattern wins over the saved custom layout; automatic hiding is ignored. */
export function layoutModeOf(
  layout: Pick<LayoutConfig, 'zen' | 'visible' | 'maximized'>,
): LayoutMode {
  if (layout.zen) return 'zen'
  const builtIn = (Object.keys(BUILT_IN_MODES) as BuiltInMode[]).find((mode) =>
    matches(BUILT_IN_MODES[mode], layout),
  )
  return builtIn ?? 'custom'
}

/** Tells a saved custom layout apart from "Custom (not saved)" when the mode is `custom`. */
export function isSavedCustomLayout(
  layout: Pick<LayoutConfig, 'visible' | 'maximized' | 'customLayout'>,
): boolean {
  return layout.customLayout !== null && matches(layout.customLayout, layout)
}
