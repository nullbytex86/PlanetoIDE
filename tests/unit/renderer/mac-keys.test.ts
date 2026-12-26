// @vitest-environment jsdom
/** Shortcuts on macOS: Cmd for the app, Ctrl for the shell. */
import { describe, expect, it, vi } from 'vitest'
import { hasPrimaryModifier, shortcutLabel } from '../../../src/renderer/platform'
import { handleCliKeyEvent } from '../../../src/renderer/features/ai/cliClipboard'
import { findBinding } from '../../../src/renderer/workbench/commands/useCommandShortcuts'

const stroke = (code: string, keys: Partial<Record<'ctrl' | 'meta' | 'shift' | 'alt', true>>) => ({
  type: 'keydown',
  key: '',
  code,
  ctrlKey: keys.ctrl ?? false,
  metaKey: keys.meta ?? false,
  shiftKey: keys.shift ?? false,
  altKey: keys.alt ?? false,
  preventDefault: () => undefined,
  getModifierState: () => false,
})

describe('hasPrimaryModifier', () => {
  it('is Cmd on a Mac and Ctrl elsewhere, never both', () => {
    expect(hasPrimaryModifier(stroke('KeyS', { meta: true }), true)).toBe(true)
    expect(hasPrimaryModifier(stroke('KeyS', { ctrl: true }), true)).toBe(false)
    expect(hasPrimaryModifier(stroke('KeyS', { ctrl: true }), false)).toBe(true)
    expect(hasPrimaryModifier(stroke('KeyS', { ctrl: true, meta: true }), true)).toBe(false)
  })
})

describe('shortcutLabel', () => {
  it.each([
    ['Close (Ctrl+W)', 'Close (⌘W)'],
    ['Ctrl+Shift+P', '⇧⌘P'],
    ['Ctrl+`', '⌃`'],
    ['Ctrl+Y', '⇧⌘Z'],
    ['Alt+Left', '⌃-'],
    ['Nothing to change', 'Nothing to change'],
  ])('writes %s as %s', (text, expected) => {
    expect(shortcutLabel(text, true)).toBe(expected)
    expect(shortcutLabel(text, false)).toBe(text)
  })
})

describe('findBinding', () => {
  it('uses Cmd, and Ctrl+- to go back', () => {
    const command = (event: ReturnType<typeof stroke>) => findBinding(event, true)?.command
    expect(command(stroke('KeyP', { meta: true, shift: true }))).toBe('view.commandPalette')
    expect(command(stroke('KeyP', { ctrl: true }))).toBeUndefined()
    expect(command(stroke('Minus', { ctrl: true }))).toBe('go.back')
    expect(command(stroke('Minus', { ctrl: true, shift: true }))).toBe('go.forward')
    expect(command(stroke('Minus', { meta: true }))).toBe('view.zoomOut')
    expect(command(stroke('ArrowLeft', { alt: true }))).toBeUndefined()
  })
})

describe('the AI CLI terminal', () => {
  it('sends Ctrl+C and Ctrl+V to the program', () => {
    const copy = vi.fn()
    for (const code of ['KeyC', 'KeyV']) {
      expect(handleCliKeyEvent(stroke(code, { ctrl: true }), () => true, copy, true)).toBe(true)
    }
    expect(handleCliKeyEvent(stroke('KeyV', { ctrl: true }), () => true, copy, false)).toBe(false)
    expect(copy).not.toHaveBeenCalled()
  })
})
