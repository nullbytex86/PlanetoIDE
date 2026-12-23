/** Scrolling that brings the inline widgets into view without taking over from the user. */
import { useWorkspaceStore } from '../../state/workspaceStore'
import { monaco } from './monacoSetup'

/** How long the first reveal follows layout changes while the shell is still settling. */
const SETTLE_MS = 1500

let revealedOnce = false

/**
 * Scrolls only if the anchor line or the widget below it is out of view. In a very short editor
 * the anchor line stays on top. Returns false while the editor has no height yet.
 */
export function revealWidget(
  editor: monaco.editor.IStandaloneCodeEditor,
  anchor: monaco.IPosition,
): boolean {
  const { height } = editor.getLayoutInfo()
  if (height <= 0) return false
  const lineTop = editor.getTopForLineNumber(anchor.lineNumber)
  // The widget ends where the next line starts; one more line gives it some context.
  const end =
    editor.getTopForLineNumber(anchor.lineNumber + 1) +
    editor.getOption(monaco.editor.EditorOption.lineHeight)
  const top = editor.getScrollTop()
  if (lineTop < top || end > top + height) {
    editor.setScrollTop(
      Math.min(lineTop, Math.max(0, end - height)),
      monaco.editor.ScrollType.Immediate,
    )
  }
  return true
}

/**
 * Reveals the widget the first time the demo file opens in this session. Any user input, a
 * pending reveal request or an already scrolled editor cancels it. Returns a disposer.
 */
export function revealOnFirstOpen(
  editor: monaco.editor.IStandaloneCodeEditor,
  anchor: monaco.IPosition,
): () => void {
  const element = editor.getDomNode()
  const busy = useWorkspaceStore.getState().revealRequest !== null || editor.getScrollTop() > 0
  if (revealedOnce || busy || !element) return () => undefined

  const events = ['wheel', 'pointerdown', 'keydown'] as const
  let timer: number | null = null
  const apply = () => {
    if (!revealWidget(editor, anchor)) return
    timer ??= window.setTimeout(finish, SETTLE_MS)
  }
  const layout = editor.onDidLayoutChange(apply)
  const frame = requestAnimationFrame(apply)
  const dispose = () => {
    if (timer !== null) {
      revealedOnce = true
      window.clearTimeout(timer)
    }
    cancelAnimationFrame(frame)
    layout.dispose()
    for (const event of events) element.removeEventListener(event, finish, true)
  }
  function finish() {
    revealedOnce = true
    dispose()
  }
  for (const event of events) element.addEventListener(event, finish, true)
  return dispose
}
