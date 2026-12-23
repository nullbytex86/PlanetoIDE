/** Runs an edit command on the code editor or on the text field that has the focus. No Monaco. */
import type { EditCommand } from './commandReceiver'

const ACTION_IDS: Readonly<Record<EditCommand, string>> = {
  undo: 'undo',
  redo: 'redo',
  selectAll: 'editor.action.selectAll',
  find: 'actions.find',
  replace: 'editor.action.startFindReplaceAction',
  expandSelection: 'editor.action.smartSelect.expand',
  shrinkSelection: 'editor.action.smartSelect.shrink',
  addCursorAbove: 'editor.action.insertCursorAbove',
  addCursorBelow: 'editor.action.insertCursorBelow',
  addNextOccurrence: 'editor.action.addSelectionToNextFindMatch',
  gotoLine: 'editor.action.gotoLine',
  gotoDefinition: 'editor.action.revealDefinition',
  nextProblem: 'editor.action.marker.next',
  previousProblem: 'editor.action.marker.prev',
}

/** Input types without a text of their own. */
const NOT_TEXT = ['button', 'checkbox', 'color', 'file', 'radio', 'range', 'reset', 'submit']

export interface FocusTarget {
  readonly tagName: string
  readonly isContentEditable?: boolean
  getAttribute(name: string): string | null
  closest(selector: string): unknown
}

export interface CodeEditorTarget {
  getModel(): unknown
  /** The code itself has the focus, not one of the fields of a widget inside the editor. */
  hasTextFocus(): boolean
  focus(): void
  trigger(source: string, handlerId: string, payload: unknown): void
}

export interface EditContext {
  readonly editor: CodeEditorTarget | null
  readonly focused: FocusTarget | null
  readonly isReadOnly: boolean
  /** A diff or a dialog covers the editor. */
  readonly isCovered: boolean
  /** `document.execCommand`: the only way to reach the undo history of a text field. */
  execInField(command: 'undo' | 'redo' | 'selectAll'): void
}

function isTextField(element: FocusTarget): boolean {
  if (element.isContentEditable || element.tagName === 'TEXTAREA') return true
  return element.tagName === 'INPUT' && !NOT_TEXT.includes(element.getAttribute('type') ?? '')
}

export function runEditCommand(command: EditCommand, context: EditContext): void {
  const { editor, focused, isReadOnly, isCovered } = context
  const isFieldCommand = command === 'undo' || command === 'redo' || command === 'selectAll'
  if (isFieldCommand && focused && !editor?.hasTextFocus()) {
    // The terminal's hidden text area: the command is not meant for the code either.
    if (focused.closest('.xterm')) return
    if (isTextField(focused)) return context.execInField(command)
  }
  if (!editor?.getModel() || isCovered) return
  if (isReadOnly && (command === 'undo' || command === 'redo' || command === 'replace')) return
  editor.focus()
  editor.trigger('menu', ACTION_IDS[command], null)
}
