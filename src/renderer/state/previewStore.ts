/** State of the Live Preview panel. Nothing here outlives the opened folder. */
import { create } from 'zustand'

export interface PreviewStore {
  /** The folder the user started the preview for; any other folder needs a new start. */
  readonly workspaceId: string | null
  /** Workspace path of the page on show. */
  readonly page: string | null
  /** Grows with every reload, so the frame loads the files again. */
  readonly revision: number
  show(workspaceId: string, page: string): void
  reload(): void
  stop(): void
}

export const usePreviewStore = create<PreviewStore>()((set) => ({
  workspaceId: null,
  page: null,
  revision: 0,
  show: (workspaceId, page) =>
    set((state) => ({ workspaceId, page, revision: state.revision + 1 })),
  reload: () => set((state) => ({ revision: state.revision + 1 })),
  stop: () => set({ workspaceId: null, page: null }),
}))
