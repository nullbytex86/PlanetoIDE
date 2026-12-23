/**
 * The comparison shown over the editor, if any. It knows nothing about Git: callers pass both
 * texts. Memory only.
 *
 * Going anywhere else in the workspace (another file, a range to reveal, another project) closes
 * the comparison, so that it never hides what was just asked for.
 */
import type { LanguageId } from '@shared/types'
import { create } from 'zustand'
import { useWorkspaceStore } from './workspaceStore'

export interface DiffContent {
  /** Identifies what is compared; opening the same id again refreshes the view. */
  readonly id: string
  readonly title: string
  /** A side that does not exist is an empty string; its label says why. */
  readonly originalLabel: string
  readonly modifiedLabel: string
  readonly languageId: LanguageId
  readonly original: string
  readonly modified: string
}

export interface DiffStore {
  readonly diff: DiffContent | null
  openDiff(diff: DiffContent): void
  closeDiff(): void
}

export const useDiffStore = create<DiffStore>()((set) => ({
  diff: null,
  openDiff: (diff) => set({ diff }),
  closeDiff: () => set({ diff: null }),
}))

useWorkspaceStore.subscribe((state, previous) => {
  const revealed = state.revealRequest !== null && state.revealRequest !== previous.revealRequest
  const moved =
    state.activeDocumentPath !== previous.activeDocumentPath ||
    state.project?.id !== previous.project?.id
  if ((revealed || moved) && useDiffStore.getState().diff) useDiffStore.getState().closeDiff()
})
