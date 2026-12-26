import type { ActivityId, HideablePanelId } from '@shared/types'
import { useEffect } from 'react'
import { hasPrimaryModifier, isMac, shortcutLabel } from '../platform'
import { isPanelShown, useLayoutStore } from '../state/layoutStore'

/** Ctrl+Shift shortcuts that show a sidebar view. */
const VIEW_SHORTCUT_CODES: Readonly<Partial<Record<string, ActivityId>>> = {
  KeyF: 'search',
  KeyG: 'source-control',
}

/** Shown in tooltips; the matching key handling is below. */
export const PANEL_SHORTCUTS: Readonly<Record<HideablePanelId, string>> = {
  primarySidebar: shortcutLabel('Ctrl+B'),
  rightSidebar: shortcutLabel('Ctrl+Alt+B'),
  bottomPanel: shortcutLabel('Ctrl+J'),
  preview: shortcutLabel('Ctrl+Alt+P'),
}

export const MAXIMIZE_PANEL_SHORTCUT = shortcutLabel('Ctrl+Alt+J')
export const TERMINAL_SHORTCUT = shortcutLabel('Ctrl+`')
export const ZEN_SHORTCUT = shortcutLabel('Alt+Shift+Z')

export function useLayoutShortcuts(): void {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return
      const state = useLayoutStore.getState()

      if (event.key === 'Escape') {
        const target = event.target
        const typing = target instanceof Element && target.closest('input, textarea, select')
        // In Zen, Escape belongs to the editor and the hidden arrangement stays as it is.
        if (!typing && !state.layout.zen && state.layout.maximized !== null) {
          event.preventDefault()
          state.restoreMaximized()
        }
        return
      }

      // AltGr arrives with Ctrl set, so this cannot take over a typed character.
      if (event.altKey && event.shiftKey && !event.ctrlKey && !event.metaKey) {
        if (event.code !== 'KeyZ' || event.repeat) return
        // Option counts as AltGr on macOS.
        if (!isMac && event.getModifierState('AltGraph')) return
        event.preventDefault()
        state.toggleZen()
        return
      }

      // AltGr arrives as Ctrl+Alt on Windows and must stay usable for typing.
      // The terminal keeps Ctrl on macOS, where Cmd+` switches between windows.
      const terminalKey = isMac && event.code === 'Backquote'
      if (!hasPrimaryModifier(event, isMac && !terminalKey)) return
      if ((!isMac && event.getModifierState('AltGraph')) || event.repeat) return

      if (event.shiftKey) {
        const activity = event.altKey ? undefined : VIEW_SHORTCUT_CODES[event.code]
        if (!activity) return
        event.preventDefault()
        // Shows the view; unlike `selectActivity` alone it never hides a visible one.
        const shown = isPanelShown(state, 'primarySidebar')
        if (!shown || state.layout.activeActivity !== activity) state.selectActivity(activity)
        return
      }

      // `code` keeps the bindings independent of the keyboard layout.
      const binding = `${event.altKey ? 'Alt+' : ''}${event.code}`
      const actions: Record<string, () => void> = {
        KeyB: () => state.togglePanel('primarySidebar'),
        'Alt+KeyB': () => state.togglePanel('rightSidebar'),
        KeyJ: () => state.togglePanel('bottomPanel'),
        'Alt+KeyJ': () => state.toggleMaximized('bottomPanel'),
        Backquote: () => state.showBottomTab('terminal'),
      }
      const action = actions[binding]
      if (!action) return
      event.preventDefault()
      action()
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])
}
