/**
 * Sizes of panels the user has not resized (`null` in `LayoutConfig`, D-042). They follow the
 * window and are never stored.
 */
import { PANEL_SIZE_LIMITS, type ResizablePanelId } from '@shared/types'
import { useSyncExternalStore } from 'react'
import { clamp } from './persistence'

export interface Viewport {
  readonly width: number
  readonly height: number
}

/** Same values as `--size-panel-gap` and `--size-center-padding`. */
export const PANEL_GAP = 8
export const CENTER_PADDING = 8

export const MIN_EDITOR_WIDTH = 320
export const MIN_PREVIEW_WIDTH = 280

const MEDIUM_WINDOW = 1440
const ULTRAWIDE_WINDOW = 2560

const AI_FOCUS_SHARE = 0.32
const AI_FOCUS_RANGE = { min: 420, max: 800 }
const BOTTOM_SHARE = 0.22
const BOTTOM_RANGE = { min: 150, max: 320 }

function byWidth(width: number, narrow: number, medium: number, wide: number): number {
  if (width < MEDIUM_WINDOW) return narrow
  return width < ULTRAWIDE_WINDOW ? medium : wide
}

/** Units per `PANEL_SIZE_LIMITS`. */
export function autoPanelSize(panel: ResizablePanelId, { width, height }: Viewport): number {
  switch (panel) {
    case 'primarySidebar':
      return byWidth(width, 280, 316, 336)
    case 'rightSidebar':
      return byWidth(width, 340, 412, 440)
    case 'aiFocus':
      return Math.round(clamp(width * AI_FOCUS_SHARE, AI_FOCUS_RANGE.min, AI_FOCUS_RANGE.max))
    case 'bottomPanel':
      return Math.round(clamp(height * BOTTOM_SHARE, BOTTOM_RANGE.min, BOTTOM_RANGE.max))
    case 'preview':
      return 0.5
  }
}

/**
 * Preview shares that keep both the editor and the preview at their minimum width. `rowWidth` is
 * the width of the two panels and the gap between them; 0 means not measured yet.
 */
export function previewShareRange(rowWidth: number): {
  readonly min: number
  readonly max: number
} {
  const limits = PANEL_SIZE_LIMITS.preview
  const shared = rowWidth - PANEL_GAP
  if (shared <= 0) return { min: limits.min, max: limits.max }
  const min = Math.max(limits.min, MIN_PREVIEW_WIDTH / shared)
  const max = Math.min(limits.max, 1 - MIN_EDITOR_WIDTH / shared)
  if (min <= max) return { min, max }
  // Too narrow for both minimums: split in proportion to them.
  const share = MIN_PREVIEW_WIDTH / (MIN_PREVIEW_WIDTH + MIN_EDITOR_WIDTH)
  return { min: share, max: share }
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener('resize', onChange)
  return () => window.removeEventListener('resize', onChange)
}

export function useAutoPanelSize(panel: ResizablePanelId): number {
  return useSyncExternalStore(subscribe, () =>
    autoPanelSize(panel, { width: window.innerWidth, height: window.innerHeight }),
  )
}

/** "Vibe Check & Tuning" starts open only when the window is at least this high. */
const TUNING_OPEN_MIN_HEIGHT = 900

export function useTuningOpen(stored: boolean | null): boolean {
  const tall = useSyncExternalStore(subscribe, () => window.innerHeight >= TUNING_OPEN_MIN_HEIGHT)
  return stored ?? tall
}
