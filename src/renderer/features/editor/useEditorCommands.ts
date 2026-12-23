import { useEffect, useLayoutEffect, useRef } from 'react'
import type { EditorCommand } from '../../state/editorCommandStore'
import { receiveEditorCommands } from './commandReceiver'

/** `accepts` must be stable; `run` may change on every render. */
export function useEditorCommands<C extends EditorCommand>(
  accepts: (command: EditorCommand) => command is C,
  run: (command: C) => void,
): void {
  const runRef = useRef(run)
  useLayoutEffect(() => {
    runRef.current = run
  })
  useEffect(() => receiveEditorCommands(accepts, (command) => runRef.current(command)), [accepts])
}
