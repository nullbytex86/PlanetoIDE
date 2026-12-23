/**
 * The gate in front of the Edit menu's Cut, Copy and Paste (D-046). Pure module (no electron).
 *
 * A compromised renderer could ask for a paste into its own field, so a command runs only in a
 * focused window, once per real activation by the user, and only when the edit can reach nothing
 * but the app's own document: never the preview iframe.
 */
import type { ClipboardCommand, OperationResult } from '@shared/types'
import { failure, success } from './ipc-guard'

/** How long after a click or a key an activation can still be used. */
export const ACTIVATION_WINDOW_MS = 1000

export interface InputGate {
  /** The user activated something: recorded from events that only real input produces. */
  note(): void
  reset(): void
  /** `true` at most once per activation, and only while it is recent. */
  consume(): boolean
}

export function createInputGate(now: () => number = () => performance.now()): InputGate {
  let notedAt: number | null = null
  return {
    note: () => {
      notedAt = now()
    },
    reset: () => {
      notedAt = null
    },
    consume: () => {
      const recent = notedAt !== null && now() - notedAt <= ACTIVATION_WINDOW_MS
      notedAt = null
      return recent
    },
  }
}

/** A click or a tap, as named by `webContents` `input-event`. Moving and scrolling do not count. */
export function isActivationPointer(type: string): boolean {
  return type === 'mouseDown' || type === 'mouseUp' || type === 'gestureTap'
}

/** The keys that activate a menu item. Ordinary typing does not count. */
export function isActivationKey(input: {
  readonly type: string
  readonly key: string
  readonly isAutoRepeat: boolean
}): boolean {
  return input.type === 'keyDown' && !input.isAutoRepeat && ['Enter', ' '].includes(input.key)
}

export interface FrameInfo {
  readonly osProcessId: number
  readonly frames: readonly FrameInfo[]
  readonly framesInSubtree: readonly FrameInfo[]
}

export interface ClipboardWindow {
  isFocused(): boolean
  readonly webContents: {
    isFocused(): boolean
    readonly focusedFrame: FrameInfo | null
    readonly mainFrame: FrameInfo
    cut(): void
    copy(): void
    paste(): void
  }
}

/**
 * `focusedFrame` is what the browser process routes the edit to, and nothing can change it between
 * the check and the call. That holds across processes only, so a child frame sharing the main
 * frame's process (where focus could move before the browser hears of it) refuses the command.
 */
function reachesOnlyTheApp({ mainFrame, focusedFrame }: ClipboardWindow['webContents']): boolean {
  if (focusedFrame !== mainFrame) return false
  return mainFrame.frames
    .flatMap((child) => child.framesInSubtree)
    .every((frame) => frame.osProcessId !== mainFrame.osProcessId)
}

/** Acts like the keyboard shortcut. The clipboard is never read by this process. */
export function runClipboardCommand(
  window: ClipboardWindow,
  userInput: InputGate,
  command: ClipboardCommand,
): OperationResult {
  const contents = window.webContents
  if (!window.isFocused() || !contents.isFocused()) {
    return failure('NOT_AVAILABLE', 'The window is not focused.')
  }
  if (!reachesOnlyTheApp(contents)) {
    return failure('NOT_AVAILABLE', 'Not available in the preview. Use the keyboard shortcut.')
  }
  if (!userInput.consume()) {
    return failure('NOT_AVAILABLE', 'Use the keyboard shortcut instead.')
  }
  contents[command]()
  return success()
}
