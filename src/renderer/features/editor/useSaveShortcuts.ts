import type { WorkspacePath } from '@shared/types'
import { useEffect } from 'react'
import { useWorkspaceStore } from '../../state/workspaceStore'
import { saveShortcut } from './saveLogic'

export const isDialogOpen = (): boolean => document.querySelector('dialog[open]') !== null

/**
 * Listens on the window, so that saving works wherever the focus is. Capture phase: widgets
 * inside the code stop their key events from bubbling.
 */
export function useSaveShortcuts(save: (path: WorkspacePath) => void, saveAll: () => void): void {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const shortcut = saveShortcut(event)
      if (!shortcut) return
      event.preventDefault()
      if (event.repeat || isDialogOpen()) return
      if (shortcut === 'save-all') return saveAll()
      const { activeDocumentPath } = useWorkspaceStore.getState()
      if (activeDocumentPath !== null) save(activeDocumentPath)
    }
    window.addEventListener('keydown', handleKeyDown, true)
    return () => window.removeEventListener('keydown', handleKeyDown, true)
  }, [save, saveAll])
}
