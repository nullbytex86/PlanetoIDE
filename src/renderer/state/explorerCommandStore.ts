/**
 * "New File" and "New Folder" requested outside the explorer (D-044). The request may be made
 * before the explorer mounts. The consumer handles every `id` once and remembers the last one
 * outside the component, so a remount does not run an old request again.
 */
import { create } from 'zustand'

interface ExplorerCommandState {
  readonly request: { readonly id: number; readonly kind: 'file' | 'directory' } | null
  startCreate(kind: 'file' | 'directory'): void
}

export const useExplorerCommandStore = create<ExplorerCommandState>()((set) => ({
  request: null,
  startCreate: (kind) => set(({ request }) => ({ request: { id: (request?.id ?? 0) + 1, kind } })),
}))
