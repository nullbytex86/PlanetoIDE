/** Watches the open folder. No electron imports, so it can run against a temporary directory. */
import { watch, type FSWatcher } from 'node:fs'
import { realpath } from 'node:fs/promises'
import type { WorkspaceChange } from '@shared/types'
import { createChangeBatcher } from './change-batcher'
import { isSamePath } from './path-guard'

/** Windows reports nothing when the watched folder itself is renamed or moved. */
const ROOT_CHECK_INTERVAL_MS = 2000

/** Returns the function that stops watching. */
export function watchWorkspace(
  root: string,
  workspaceId: string,
  emit: (change: WorkspaceChange) => void,
): () => void {
  const batcher = createChangeBatcher(workspaceId, emit)
  let watcher: FSWatcher | null = null
  let interval: ReturnType<typeof setInterval> | null = null
  let stopped = false

  const stop = (): void => {
    stopped = true
    if (interval !== null) clearInterval(interval)
    batcher.dispose()
    watcher?.close()
    watcher = null
  }
  const fail = (): void => {
    if (stopped) return
    stop()
    emit({ type: 'unavailable', workspaceId })
  }
  const checkRoot = (): void => {
    realpath(root).then(
      (real) => {
        if (!isSamePath(real, root)) fail()
      },
      () => fail(),
    )
  }

  try {
    watcher = watch(root, { recursive: true }, (_event, filename) => batcher.add(filename))
    watcher.on('error', fail)
    interval = setInterval(checkRoot, ROOT_CHECK_INTERVAL_MS)
    interval.unref()
  } catch {
    // Reported after the caller has received the workspace.
    queueMicrotask(fail)
  }
  return stop
}
