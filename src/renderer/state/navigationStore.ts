/**
 * Back and forward through the documents that were active. Memory only, cleared when the project
 * changes. The store follows the workspace by itself, so nobody has to record a visit.
 */
import type { WorkspacePath } from '@shared/types'
import { create } from 'zustand'
import { useWorkspaceStore } from './workspaceStore'

export interface NavigationLocation {
  readonly path: WorkspacePath
  readonly line: number
}

export const HISTORY_SIZE = 50

export interface NavigationStore {
  /** Oldest first. */
  readonly entries: readonly NavigationLocation[]
  /** The current entry; -1 while the history is empty. */
  readonly index: number
  /** A document became active. Drops the forward entries, unless it is the current one. */
  visit(path: WorkspacePath): void
  /** Remembers where the cursor is in the current entry. */
  setLine(path: WorkspacePath, line: number): void
  /** Opens the previous (-1) or next (1) location; files that cannot be opened are dropped. */
  go(direction: -1 | 1): Promise<void>
  clear(): void
}

export const canGo = (
  state: Pick<NavigationStore, 'entries' | 'index'>,
  direction: -1 | 1,
): boolean => state.entries[state.index + direction] !== undefined

let moving = false

export const useNavigationStore = create<NavigationStore>()((set, get) => ({
  entries: [],
  index: -1,

  visit: (path) => {
    const { entries, index } = get()
    if (entries[index]?.path === path) return
    const next = [...entries.slice(0, index + 1), { path, line: 1 }].slice(-HISTORY_SIZE)
    set({ entries: next, index: next.length - 1 })
  },

  setLine: (path, line) => {
    const { entries, index } = get()
    const current = entries[index]
    if (current?.path !== path || current.line === line) return
    set({ entries: entries.map((entry, at) => (at === index ? { path, line } : entry)) })
  },

  go: async (direction) => {
    if (moving) return
    moving = true
    try {
      for (;;) {
        const { entries, index } = get()
        const target = index + direction
        const location = entries[target]
        if (!location) return
        set({ index: target })
        const position = { line: location.line, column: 1 }
        const result = await useWorkspaceStore
          .getState()
          .revealRange(location.path, { start: position, end: position })
        // A changed entry means that the history was cleared while the file was being read.
        if (result.ok || get().entries[target]?.path !== location.path) return
        set((state) => ({
          entries: state.entries.filter((_, at) => at !== target),
          index: direction === -1 ? index - 1 : index,
        }))
      }
    } finally {
      moving = false
    }
  },

  clear: () => set({ entries: [], index: -1 }),
}))

useWorkspaceStore.subscribe((state, previous) => {
  const history = useNavigationStore.getState()
  const projectChanged = state.project?.id !== previous.project?.id
  if (projectChanged) history.clear()
  const path = state.activeDocumentPath
  if (path === null) return
  if (projectChanged || path !== previous.activeDocumentPath) {
    useNavigationStore.getState().visit(path)
  } else if (state.cursor && state.cursor !== previous.cursor) {
    history.setLine(path, state.cursor.line)
  }
})
