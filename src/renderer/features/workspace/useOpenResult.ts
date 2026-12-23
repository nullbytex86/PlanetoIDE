import type { TextRange, WorkspacePath } from '@shared/types'
import { useState } from 'react'
import { useWorkspaceStore } from '../../state/workspaceStore'

/** Opens a result in the editor and remembers which one it was. */
export function useOpenResult(onResultOpened?: (path: WorkspacePath) => void) {
  const revealRange = useWorkspaceStore((state) => state.revealRange)
  const [current, setCurrent] = useState<string | null>(null)
  const [openError, setOpenError] = useState('')

  const open = async (path: WorkspacePath, range: TextRange, key: string) => {
    setCurrent(key)
    const result = await revealRange(path, range)
    setOpenError(result.ok || result.error.code === 'STALE_WORKSPACE' ? '' : result.error.message)
    if (result.ok) onResultOpened?.(path)
  }

  return { current, openError, open }
}
