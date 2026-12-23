import type { HideablePanelId } from '@shared/types'

/** Panels below these window widths are hidden automatically, without changing the saved layout. */
export const AUTO_HIDE_BELOW: Readonly<Partial<Record<HideablePanelId, number>>> = {
  rightSidebar: 1280,
  primarySidebar: 1024,
  preview: 900,
}

export function autoHiddenFor(width: number): Record<HideablePanelId, boolean> {
  const hidden = (panel: HideablePanelId): boolean => width < (AUTO_HIDE_BELOW[panel] ?? 0)
  return {
    primarySidebar: hidden('primarySidebar'),
    rightSidebar: hidden('rightSidebar'),
    bottomPanel: hidden('bottomPanel'),
    preview: hidden('preview'),
  }
}
