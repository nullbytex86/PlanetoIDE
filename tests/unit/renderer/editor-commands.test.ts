import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  isDocumentCommand,
  isEditCommand,
  receiveEditorCommands,
} from '../../../src/renderer/features/editor/commandReceiver'
import {
  runEditCommand,
  type EditContext,
  type FocusTarget,
} from '../../../src/renderer/features/editor/editCommands'
import {
  useEditorCommandStore,
  type EditorCommand,
} from '../../../src/renderer/state/editorCommandStore'

const send = (...commands: EditorCommand[]) =>
  commands.forEach((command) => useEditorCommandStore.getState().dispatch(command))

describe('receiving editor commands', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())

  it('runs every request exactly once, in the receiver it belongs to', () => {
    const edit = vi.fn()
    const documents = vi.fn()
    // Two receivers of one kind, as after a double mount.
    const stop = [
      receiveEditorCommands(isEditCommand, edit),
      receiveEditorCommands(isEditCommand, edit),
      receiveEditorCommands(isDocumentCommand, documents),
    ]

    send('find', 'save', 'find')
    expect(edit).not.toHaveBeenCalled()
    vi.runAllTimers()

    expect(edit.mock.calls).toEqual([['find'], ['find']])
    expect(documents.mock.calls).toEqual([['save']])
    stop.forEach((dispose) => dispose())
  })

  it('does not run an old request after a remount', () => {
    const run = vi.fn()
    receiveEditorCommands(isEditCommand, run)()
    send('undo')

    const stop = receiveEditorCommands(isEditCommand, run)
    vi.runAllTimers()
    expect(run).not.toHaveBeenCalled()

    send('redo')
    vi.runAllTimers()
    expect(run.mock.calls).toEqual([['redo']])
    stop()
  })

  it('drops a request whose receiver is gone before it runs', () => {
    const run = vi.fn()
    const stop = receiveEditorCommands(isDocumentCommand, run)
    send('closeActive')
    stop()
    vi.runAllTimers()
    expect(run).not.toHaveBeenCalled()
  })
})

const field = (tagName: string, inside: string | null = null): FocusTarget => ({
  tagName,
  getAttribute: () => null,
  closest: (selector) => (selector === inside ? {} : null),
})

function context(change: Partial<EditContext> = {}, hasTextFocus = false) {
  const editor = {
    getModel: () => ({}),
    hasTextFocus: () => hasTextFocus,
    focus: vi.fn(),
    trigger: vi.fn(),
  }
  const execInField = vi.fn()
  const value: EditContext = {
    editor,
    focused: null,
    isReadOnly: false,
    isCovered: false,
    execInField,
    ...change,
  }
  return { value, editor, execInField }
}

describe('running an edit command', () => {
  it('acts on a text field that has the focus', () => {
    for (const command of ['undo', 'redo', 'selectAll'] as const) {
      const { value, editor, execInField } = context({ focused: field('INPUT') })
      runEditCommand(command, value)
      expect(execInField.mock.calls).toEqual([[command]])
      expect(editor.trigger).not.toHaveBeenCalled()
    }
  })

  it('acts on the code when the code or a button has the focus', () => {
    for (const hasTextFocus of [true, false]) {
      const focused = field(hasTextFocus ? 'TEXTAREA' : 'BUTTON')
      const { value, editor, execInField } = context({ focused }, hasTextFocus)
      runEditCommand('undo', value)
      expect(editor.focus).toHaveBeenCalledOnce()
      expect(editor.trigger.mock.calls).toEqual([['menu', 'undo', null]])
      expect(execInField).not.toHaveBeenCalled()
    }
  })

  it('leaves the code alone when it is read-only, covered or the terminal has the focus', () => {
    const cases = [
      context({ isReadOnly: true }),
      context({ isCovered: true }),
      context({ focused: field('TEXTAREA', '.xterm') }),
    ]
    for (const { value, editor, execInField } of cases) {
      runEditCommand('undo', value)
      expect(editor.trigger).not.toHaveBeenCalled()
      expect(execInField).not.toHaveBeenCalled()
    }
  })

  it('still finds and selects in a read-only file, but does not replace', () => {
    const { value, editor } = context({ isReadOnly: true })
    runEditCommand('replace', value)
    runEditCommand('find', value)
    runEditCommand('selectAll', value)
    expect(editor.trigger.mock.calls.map(([, id]) => id)).toEqual([
      'actions.find',
      'editor.action.selectAll',
    ])
  })
})
