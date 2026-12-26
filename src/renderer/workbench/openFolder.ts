import { useEffect } from 'react'
import { hasPrimaryModifier, shortcutLabel } from '../platform'
import { isDesktop } from '../services/planeto'
import { useWorkspaceStore } from '../state/workspaceStore'
import { openActivity } from './integration/navigation'

export const OPEN_FOLDER_SHORTCUT = shortcutLabel('Ctrl+O')

/** Opens a folder from outside the explorer; a failure is shown there. */
export async function openFolderFromShell(): Promise<void> {
  const result = await useWorkspaceStore.getState().openFolder()
  if (result.ok) return
  const { code, message } = result.error
  if (code === 'CANCELLED' || code === 'STALE_WORKSPACE') return
  useWorkspaceStore.setState({ notice: message })
  openActivity('explorer')
}

export function useOpenFolderShortcut(): void {
  useEffect(() => {
    if (!isDesktop) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.code !== 'KeyO') return
      if (!hasPrimaryModifier(event) || event.altKey || event.shiftKey || event.repeat) return
      event.preventDefault()
      void openFolderFromShell()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])
}
