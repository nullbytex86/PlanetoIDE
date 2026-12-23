/**
 * Receives the commands of `editorCommandStore`. Only requests made while subscribed are seen, and
 * the last handled id lives outside any component, so each one runs once and never again after a
 * remount.
 */
import { useEditorCommandStore, type EditorCommand } from '../../state/editorCommandStore'

/** Handled by the file view: they concern documents and tabs. */
export type DocumentCommand = Extract<EditorCommand, 'save' | 'saveAs' | 'saveAll' | 'closeActive'>
/** Handled by the code editor. */
export type EditCommand = Exclude<EditorCommand, DocumentCommand>

export function isDocumentCommand(command: EditorCommand): command is DocumentCommand {
  return (
    command === 'save' || command === 'saveAs' || command === 'saveAll' || command === 'closeActive'
  )
}

export const isEditCommand = (command: EditorCommand): command is EditCommand =>
  !isDocumentCommand(command)

let handledId = 0

/**
 * `run` is called in a later task: the menu or palette that sent the command closes first and hands
 * the focus back to where the command has to act. Returns a disposer.
 */
export function receiveEditorCommands<C extends EditorCommand>(
  accepts: (command: EditorCommand) => command is C,
  run: (command: C) => void,
): () => void {
  const timers = new Set<ReturnType<typeof setTimeout>>()
  const unsubscribe = useEditorCommandStore.subscribe(({ request }) => {
    if (!request || request.id <= handledId) return
    const { id, command } = request
    if (!accepts(command)) return
    handledId = id
    const timer = setTimeout(() => {
      timers.delete(timer)
      run(command)
    })
    timers.add(timer)
  })
  return () => {
    unsubscribe()
    for (const timer of timers) clearTimeout(timer)
  }
}
