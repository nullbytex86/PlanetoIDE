import { describe, expect, it, vi } from 'vitest'
import {
  ACTIVATION_WINDOW_MS,
  createInputGate,
  isActivationKey,
  isActivationPointer,
  runClipboardCommand,
  type ClipboardWindow,
  type FrameInfo,
} from '../../../src/main/core/clipboard'

const frame = (osProcessId: number, children: readonly FrameInfo[] = []): FrameInfo => ({
  osProcessId,
  frames: children,
  get framesInSubtree(): readonly FrameInfo[] {
    return [this, ...children.flatMap((child) => child.framesInSubtree)]
  },
})

interface Setup {
  readonly windowFocused?: boolean
  readonly contentsFocused?: boolean
  readonly focus?: 'main' | 'preview' | 'none'
  /** Process of the preview; the main frame has 1. */
  readonly previewProcess?: number
}

function setup({
  windowFocused = true,
  contentsFocused = true,
  focus = 'main',
  previewProcess = 2,
}: Setup = {}) {
  const preview = frame(previewProcess)
  const mainFrame = frame(1, [preview])
  const edits = { cut: vi.fn(), copy: vi.fn(), paste: vi.fn() }
  const window: ClipboardWindow = {
    isFocused: () => windowFocused,
    webContents: {
      isFocused: () => contentsFocused,
      focusedFrame: focus === 'main' ? mainFrame : focus === 'preview' ? preview : null,
      mainFrame,
      ...edits,
    },
  }
  let time = 0
  const gate = createInputGate(() => time)
  const wait = (ms: number) => {
    time += ms
  }
  return { window, edits, gate, wait }
}

const refused = { ok: false, error: { code: 'NOT_AVAILABLE' } }

describe('clipboard commands', () => {
  it.each(['cut', 'copy', 'paste'] as const)(
    'runs %s once per activation and returns no content',
    (command) => {
      const { window, edits, gate } = setup()
      gate.note()
      expect(runClipboardCommand(window, gate, command)).toStrictEqual({
        ok: true,
        value: undefined,
      })
      expect(runClipboardCommand(window, gate, command)).toMatchObject(refused)
      expect(edits[command]).toHaveBeenCalledOnce()
    },
  )

  it('refuses paste without user input, with old input and after a reset', () => {
    const { window, edits, gate, wait } = setup()
    expect(runClipboardCommand(window, gate, 'paste')).toMatchObject(refused)
    gate.note()
    wait(ACTIVATION_WINDOW_MS + 1)
    expect(runClipboardCommand(window, gate, 'paste')).toMatchObject(refused)
    gate.note()
    gate.reset()
    expect(runClipboardCommand(window, gate, 'paste')).toMatchObject(refused)
    expect(edits.paste).not.toHaveBeenCalled()
  })

  it.each<[string, Setup]>([
    ['the window is not focused', { windowFocused: false }],
    ['the page is not focused', { contentsFocused: false }],
    ['the preview has the focus', { focus: 'preview' }],
    ['no frame has the focus', { focus: 'none' }],
    ['the preview shares the process of the app', { previewProcess: 1 }],
  ])('refuses every command when %s', (_name, options) => {
    const { window, edits, gate } = setup(options)
    for (const command of ['cut', 'copy', 'paste'] as const) {
      gate.note()
      expect(runClipboardCommand(window, gate, command)).toMatchObject(refused)
      expect(edits[command]).not.toHaveBeenCalled()
    }
  })

  it('counts clicks and activation keys, not movement or typing', () => {
    expect(['mouseDown', 'mouseUp', 'gestureTap'].every(isActivationPointer)).toBe(true)
    expect(['mouseMove', 'mouseWheel', 'rawKeyDown', 'char'].some(isActivationPointer)).toBe(false)
    const key = { type: 'keyDown', key: 'Enter', isAutoRepeat: false }
    expect(isActivationKey(key)).toBe(true)
    expect(isActivationKey({ ...key, key: ' ' })).toBe(true)
    expect(isActivationKey({ ...key, key: 'a' })).toBe(false)
    expect(isActivationKey({ ...key, type: 'keyUp' })).toBe(false)
    expect(isActivationKey({ ...key, isAutoRepeat: true })).toBe(false)
  })
})
