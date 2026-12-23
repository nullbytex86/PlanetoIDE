/** Collects file watcher events into `WorkspaceChange`s. Pure module (no electron). */
import type { WorkspaceChange } from '@shared/types'
import { isWorkspacePath, WORKSPACE_LIMITS } from '@shared/workspace-protocol'
import { TEMP_SUFFIX } from './file-service'

export const CHANGE_DELAY_MS = 200

export interface ChangeBatcher {
  /** `filename` as reported by `fs.watch`, relative to the root; `null` when it is unknown. */
  add(filename: string | null): void
  dispose(): void
}

export function createChangeBatcher(
  workspaceId: string,
  emit: (change: WorkspaceChange) => void,
): ChangeBatcher {
  const paths = new Set<string>()
  let overflow = false
  let timer: ReturnType<typeof setTimeout> | null = null
  let disposed = false

  const flush = (): void => {
    timer = null
    const change: WorkspaceChange = overflow
      ? { type: 'overflow', workspaceId }
      : { type: 'changed', workspaceId, paths: [...paths] }
    paths.clear()
    overflow = false
    emit(change)
  }

  return {
    add: (filename) => {
      if (disposed) return
      if (filename === null) {
        overflow = true
      } else {
        const path = filename.replaceAll('\\', '/')
        // Also drops `.git`, which is not a workspace path.
        if (!isWorkspacePath(path) || path.endsWith(TEMP_SUFFIX)) return
        if (!overflow) paths.add(path)
        if (paths.size > WORKSPACE_LIMITS.changePaths) overflow = true
      }
      if (overflow) paths.clear()
      // Not restarted by later events, so a constantly changing folder is still reported.
      timer ??= setTimeout(flush, CHANGE_DELAY_MS)
    },
    dispose: () => {
      disposed = true
      if (timer !== null) clearTimeout(timer)
      timer = null
      paths.clear()
    },
  }
}
