import type { ResizablePanelId } from '@shared/types'
import { useAutoPanelSize } from '../layout/autoSize'
import { useLayoutStore } from '../state/layoutStore'

/** The size chosen by the user, or the automatic one for this window. */
export function usePanelSize(panel: ResizablePanelId): number {
  const stored = useLayoutStore((state) => state.layout.sizes[panel])
  const automatic = useAutoPanelSize(panel)
  return stored ?? automatic
}

/** Undoes a cancelled drag, including a size that was automatic before it. */
export function captureSizeRestore(panel: ResizablePanelId): () => void {
  const stored = useLayoutStore.getState().layout.sizes[panel]
  return () => {
    const { setPanelSize, resetPanelSize } = useLayoutStore.getState()
    if (stored === null) resetPanelSize(panel)
    else setPanelSize(panel, stored)
  }
}
