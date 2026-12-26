import { describe, expect, it, vi } from 'vitest'
import {
  formatCliImagePath,
  handleCliKeyEvent,
  sanitizeCliPaste,
  type CliKeyStroke,
} from '../../../src/renderer/features/ai/cliClipboard'

function keyEvent(patch: Partial<CliKeyStroke> = {}): CliKeyStroke {
  return {
    type: 'keydown',
    code: 'KeyA',
    key: 'a',
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    metaKey: false,
    preventDefault: vi.fn(),
    getModifierState: () => false,
    ...patch,
  }
}

describe('sanitizeCliPaste', () => {
  it('keeps multi-line text, tabs, and unicode intact', () => {
    expect(sanitizeCliPaste('pierwsza\r\ndruga\tzażółć\ntrzecia')).toBe(
      'pierwsza\r\ndruga\tzażółć\ntrzecia',
    )
  })

  it('strips escape and control characters that could break bracketed paste', () => {
    expect(sanitizeCliPaste('a\u001b[201~b\u0003\u007f\u009bc\u0000')).toBe('a[201~bc')
  })
})

describe('formatCliImagePath', () => {
  it('leaves simple paths unquoted and quotes paths with spaces', () => {
    expect(formatCliImagePath('C:\\Temp\\paste-1.png')).toBe('C:\\Temp\\paste-1.png')
    expect(formatCliImagePath('C:\\Users\\Jan Kowalski\\Temp\\paste-1.png')).toBe(
      '"C:\\Users\\Jan Kowalski\\Temp\\paste-1.png"',
    )
  })
})

describe('handleCliKeyEvent', () => {
  it('lets native paste run for Ctrl+V, Ctrl+Shift+V, and Shift+Insert', () => {
    const execCopy = vi.fn()
    expect(
      handleCliKeyEvent(keyEvent({ ctrlKey: true, code: 'KeyV', key: 'v' }), () => false, execCopy),
    ).toBe(false)
    expect(
      handleCliKeyEvent(
        keyEvent({ ctrlKey: true, shiftKey: true, code: 'KeyV', key: 'V' }),
        () => false,
        execCopy,
      ),
    ).toBe(false)
    expect(
      handleCliKeyEvent(
        keyEvent({ shiftKey: true, code: 'Insert', key: 'Insert' }),
        () => false,
        execCopy,
      ),
    ).toBe(false)
    expect(execCopy).not.toHaveBeenCalled()
  })

  it('lets native copy run for Ctrl+C with selection and sends SIGINT without selection', () => {
    const execCopy = vi.fn()
    const withSelection = keyEvent({ ctrlKey: true, code: 'KeyC', key: 'c' })
    expect(handleCliKeyEvent(withSelection, () => true, execCopy)).toBe(false)
    expect(execCopy).not.toHaveBeenCalled()

    const withoutSelection = keyEvent({ ctrlKey: true, code: 'KeyC', key: 'c' })
    expect(handleCliKeyEvent(withoutSelection, () => false, execCopy)).toBe(true)
  })

  it('runs execCommand copy for Ctrl+Shift+C and Ctrl+Insert when text is selected', () => {
    const execCopy = vi.fn()
    const shiftC = keyEvent({ ctrlKey: true, shiftKey: true, code: 'KeyC', key: 'C' })
    expect(handleCliKeyEvent(shiftC, () => true, execCopy)).toBe(false)
    expect(shiftC.preventDefault).toHaveBeenCalledTimes(1)
    expect(execCopy).toHaveBeenCalledTimes(1)

    const ctrlInsert = keyEvent({ ctrlKey: true, code: 'Insert', key: 'Insert' })
    expect(handleCliKeyEvent(ctrlInsert, () => true, execCopy)).toBe(false)
    expect(ctrlInsert.preventDefault).toHaveBeenCalledTimes(1)
    expect(execCopy).toHaveBeenCalledTimes(2)
  })

  it('does not send SIGINT on Ctrl+Shift+C when nothing is selected', () => {
    const execCopy = vi.fn()
    expect(
      handleCliKeyEvent(
        keyEvent({ ctrlKey: true, shiftKey: true, code: 'KeyC', key: 'C' }),
        () => false,
        execCopy,
      ),
    ).toBe(false)
    expect(execCopy).not.toHaveBeenCalled()
  })
})
