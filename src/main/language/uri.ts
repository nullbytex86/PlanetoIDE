/**
 * The only place where workspace paths and `file:` URIs meet. The server spells URIs its own way
 * (`file:///c%3A/...`), so compare the returned paths, never URI strings. Pure module.
 */
import { isAbsolute, join, relative, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import type { WorkspacePath } from '@shared/types'
import { isWorkspacePath } from '@shared/workspace-protocol'
import { type GuardContext, isInsideOrEqual } from '../workspace/path-guard'

/** Key under which two spellings of one file are the same. */
export function comparablePath(path: WorkspacePath): string {
  return process.platform === 'win32' ? path.toLowerCase() : path
}

export function toFileUri(root: string, path: WorkspacePath): string {
  return pathToFileURL(path === '' ? root : join(root, ...path.split('/'))).href
}

/**
 * `null` for everything the renderer must not hear about: other schemes, network shares, files
 * outside the root or in the IDE's own data, and names such as `.git`.
 */
export function fromFileUri(context: GuardContext, uri: string): WorkspacePath | null {
  let target: string
  try {
    const url = new URL(uri)
    if (url.protocol !== 'file:' || url.hostname !== '') return null
    target = fileURLToPath(url)
  } catch {
    return null
  }
  if (isInsideOrEqual(target, context.protectedDirectory)) return null
  const inside = relative(context.root, target)
  if (inside === '' || isAbsolute(inside)) return null
  const path = inside.split(sep).join('/')
  return isWorkspacePath(path) ? path : null
}
