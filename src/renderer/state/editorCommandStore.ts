/**
 * Commands sent to the editor from outside it (menu, palette), so that no module needs a global
 * editor instance (D-044). The consumer handles every `id` once and remembers the last one outside
 * the component, so a remount does not run an old request again.
 */
import { create } from 'zustand'

export type EditorCommand =
  | 'undo'
  | 'redo'
  | 'selectAll'
  | 'find'
  | 'replace'
  | 'expandSelection'
  | 'shrinkSelection'
  | 'addCursorAbove'
  | 'addCursorBelow'
  | 'addNextOccurrence'
  | 'gotoLine'
  | 'gotoDefinition'
  | 'nextProblem'
  | 'previousProblem'
  | 'save'
  | 'saveAs'
  | 'saveAll'
  | 'closeActive'

interface EditorCommandState {
  readonly request: { readonly id: number; readonly command: EditorCommand } | null
  dispatch(command: EditorCommand): void
}

export const useEditorCommandStore = create<EditorCommandState>()((set) => ({
  request: null,
  dispatch: (command) =>
    set(({ request }) => ({ request: { id: (request?.id ?? 0) + 1, command } })),
}))
