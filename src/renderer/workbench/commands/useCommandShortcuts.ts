/**
 * Key handling of the shortcuts that no other module owns. The others stay where they are:
 * `layout/shortcuts`, `openFolder`, the save shortcuts of the editor and Monaco itself.
 */
import { useEffect } from 'react'
import { hasPrimaryModifier, isMac } from '../../platform'
import { useWorkspaceStore } from '../../state/workspaceStore'
import { findCommand } from './registry'
import { useShellStore } from './shellStore'

interface Binding {
  readonly command: string
  readonly code: string
  /** Ctrl, or Cmd on macOS. */
  readonly ctrl?: boolean
  readonly shift?: boolean
  readonly alt?: boolean
  /** In the terminal the keys belong to the shell. */
  readonly yieldsToTerminal?: boolean
  /** Inside Monaco or text inputs, let the native field handle its own undo/redo. */
  readonly yieldsToText?: boolean
}

export const BINDINGS: readonly Binding[] = [
  { command: 'file.newFile', code: 'KeyN', ctrl: true, yieldsToTerminal: true },
  { command: 'edit.undo', code: 'KeyZ', ctrl: true, yieldsToTerminal: true, yieldsToText: true },
  { command: 'edit.redo', code: 'KeyY', ctrl: true, yieldsToTerminal: true, yieldsToText: true },
  {
    command: 'edit.redo',
    code: 'KeyZ',
    ctrl: true,
    shift: true,
    yieldsToTerminal: true,
    yieldsToText: true,
  },
  { command: 'go.file', code: 'KeyP', ctrl: true, yieldsToTerminal: true },
  { command: 'view.commandPalette', code: 'KeyP', ctrl: true, shift: true },
  { command: 'view.explorer', code: 'KeyE', ctrl: true, shift: true },
  { command: 'go.back', code: 'ArrowLeft', alt: true, yieldsToTerminal: true },
  { command: 'go.forward', code: 'ArrowRight', alt: true, yieldsToTerminal: true },
  { command: 'file.preferences', code: 'Comma', ctrl: true },
  { command: 'view.zoomIn', code: 'Equal', ctrl: true },
  { command: 'view.zoomIn', code: 'NumpadAdd', ctrl: true },
  { command: 'view.zoomOut', code: 'Minus', ctrl: true },
  { command: 'view.zoomOut', code: 'NumpadSubtract', ctrl: true },
  { command: 'view.zoomReset', code: 'Digit0', ctrl: true },
  { command: 'view.zoomReset', code: 'Numpad0', ctrl: true },
]

/** Option with an arrow moves by words on macOS, so going back has its own keys there, with Ctrl. */
const MAC_HISTORY_BINDINGS: readonly Binding[] = [
  { command: 'go.back', code: 'Minus', yieldsToTerminal: true },
  { command: 'go.forward', code: 'Minus', shift: true, yieldsToTerminal: true },
]

type Stroke = Pick<KeyboardEvent, 'code' | 'ctrlKey' | 'shiftKey' | 'altKey' | 'metaKey'>

export function findBinding(event: Stroke, mac = isMac): Binding | undefined {
  const primary = hasPrimaryModifier(event, mac)
  const onlyMacCtrl = mac && event.ctrlKey && !event.metaKey
  if ((event.ctrlKey || event.metaKey) && !primary && !onlyMacCtrl) return undefined
  return (onlyMacCtrl ? MAC_HISTORY_BINDINGS : BINDINGS).find(
    (binding) =>
      binding.code === event.code &&
      (binding.ctrl ?? false) === primary &&
      !(mac && binding.code.startsWith('Arrow')) &&
      (binding.shift ?? false) === event.shiftKey &&
      (binding.alt ?? false) === event.altKey,
  )
}

export function useCommandShortcuts(): void {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      // AltGr arrives as Ctrl+Alt and types characters.
      if (event.defaultPrevented) return
      if (!isMac && event.getModifierState('AltGraph')) return
      const binding = findBinding(event)
      const command = binding && findCommand(binding.command)
      if (!binding || !command) return
      const target = event.target instanceof Element ? event.target : null
      if (binding.yieldsToTerminal && target?.closest('.xterm')) return
      if (
        binding.yieldsToText &&
        (target?.matches('input, textarea, [contenteditable="true"]') ||
          target?.closest('.monaco-editor'))
      ) {
        return
      }
      // A dialog owns the keyboard; the palette only lets itself be switched.
      if (document.querySelector('dialog[open]')) {
        const switchesPalette = binding.command === 'go.file' || binding.code === 'KeyP'
        if (useShellStore.getState().paletteQuery === null || !switchesPalette) return
      }
      event.preventDefault()
      event.stopPropagation()
      if (event.repeat) return
      const reason = command.unavailableReason()
      if (reason === null) void command.run()
      else if (command.id === 'file.newFile') {
        useWorkspaceStore.setState({ notice: `${command.title}: ${reason}` })
      }
    }
    // Capture phase: widgets inside the editor stop their key events from bubbling.
    window.addEventListener('keydown', handleKeyDown, true)
    return () => window.removeEventListener('keydown', handleKeyDown, true)
  }, [])
}
