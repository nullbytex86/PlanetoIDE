/** Cross-region navigation used by the composition components. */
import type { ActivityId } from '@shared/types'
import { isPanelShown, useLayoutStore } from '../../state/layoutStore'

/** Brings the editor back when a maximized preview or bottom panel covers it. */
export function revealEditor(): void {
  const { layout, restoreMaximized } = useLayoutStore.getState()
  if (layout.maximized !== null && layout.maximized !== 'editor') restoreMaximized()
}

/** Shows a sidebar view. Unlike `selectActivity`, it never hides an already visible one. */
export function openActivity(activity: ActivityId): void {
  const state = useLayoutStore.getState()
  const visible = isPanelShown(state, 'primarySidebar')
  if (visible && state.layout.activeActivity === activity) return
  state.selectActivity(activity)
}

export function openProblems(): void {
  useLayoutStore.getState().showBottomTab('problems')
}
