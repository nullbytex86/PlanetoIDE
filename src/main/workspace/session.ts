/** Runtime validation of persisted and received workspace sessions. Pure module (no electron). */
import type { WorkspaceSession } from '@shared/types'
import { isWorkspacePath, WORKSPACE_LIMITS } from '@shared/workspace-protocol'

export const EMPTY_SESSION: WorkspaceSession = {
  expandedPaths: [],
  openPaths: [],
  activePath: null,
}

/** A plain object with exactly the given own keys, no more and no fewer. */
export function hasExactKeys<K extends string>(
  value: unknown,
  keys: readonly K[],
): value is Record<K, unknown> {
  if (typeof value !== 'object' || value === null) return false
  const prototype: unknown = Object.getPrototypeOf(value)
  if (prototype !== Object.prototype && prototype !== null) return false
  return Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key))
}

function isPathList(value: unknown, limit: number): boolean {
  // `Array.from` turns holes into `undefined`, which `every` alone would skip.
  return Array.isArray(value) && value.length <= limit && Array.from(value).every(isWorkspacePath)
}

export function isWorkspaceSession(value: unknown): value is WorkspaceSession {
  return (
    hasExactKeys(value, ['expandedPaths', 'openPaths', 'activePath']) &&
    isPathList(value.expandedPaths, WORKSPACE_LIMITS.sessionExpandedPaths) &&
    isPathList(value.openPaths, WORKSPACE_LIMITS.sessionOpenPaths) &&
    (value.activePath === null || isWorkspacePath(value.activePath))
  )
}
