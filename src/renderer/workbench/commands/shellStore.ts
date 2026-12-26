/** State of the shell's own overlays (palette, dialogs) and the app information. Memory only. */
import type { AppInfo, OperationResult } from '@shared/types'
import { create } from 'zustand'
import { planeto } from '../../services/planeto'
import { useWorkspaceStore } from '../../state/workspaceStore'

import type { SettingsCategory } from '../../features/settings'

export type ShellDialog = 'shortcuts' | 'about' | 'settings' | 'newProject'

interface ShellState {
  /** Text of the open palette (`>` searches commands), or `null` while it is closed. */
  readonly paletteQuery: string | null
  readonly dialog: ShellDialog | null
  readonly settingsCategory: SettingsCategory
  /** `null` until known, and in the browser. */
  readonly appInfo: AppInfo | null
  openPalette(mode: 'files' | 'commands'): void
  setPaletteQuery(query: string): void
  closePalette(): void
  openDialog(dialog: ShellDialog): void
  openSettings(category?: SettingsCategory): void
  closeDialog(): void
}

export const useShellStore = create<ShellState>()((set) => ({
  paletteQuery: null,
  dialog: null,
  settingsCategory: 'general',
  appInfo: null,
  openPalette: (mode) => set({ paletteQuery: mode === 'commands' ? '>' : '' }),
  setPaletteQuery: (paletteQuery) => set({ paletteQuery }),
  closePalette: () => set({ paletteQuery: null }),
  openDialog: (dialog) => set({ dialog }),
  openSettings: (category = 'general') => set({ dialog: 'settings', settingsCategory: category }),
  closeDialog: () => set({ dialog: null }),
}))

planeto.app
  .getInfo()
  .then((result) => {
    if (result.ok) useShellStore.setState({ appInfo: result.value })
  })
  // Optional information: the shell works without it.
  .catch(() => {})

/** Puts a failure where the status bar shows it; returns whether the operation succeeded. */
export function reportFailure(result: OperationResult<unknown>): boolean {
  if (result.ok) return true
  const { code, message } = result.error
  if (code !== 'CANCELLED' && code !== 'STALE_WORKSPACE') {
    useWorkspaceStore.setState({ notice: message })
  }
  return false
}
