/**
 * The files of the opened folder that a search may look at. Links and junctions are not followed.
 * Pure module (no electron).
 */
import type { Dirent } from 'node:fs'
import { lstat, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { SEARCH_IGNORED_DIRECTORIES } from '@shared/search'
import type { WorkspacePath } from '@shared/types'
import { entryNameProblem, isWorkspacePath } from '@shared/workspace-protocol'
import { isInsideOrEqual, resolveExisting, type GuardContext } from '../workspace/path-guard'
import type { PathMatcher } from './glob'

const IGNORED = new Set<string>(SEARCH_IGNORED_DIRECTORIES)

export interface WalkFilters {
  readonly include: PathMatcher | null
  readonly exclude: PathMatcher | null
}

/** Windows reports every reparse point as a link, also cloud placeholders: `lstat` knows. */
async function kindOf(dirent: Dirent, target: string): Promise<'file' | 'directory' | null> {
  if (dirent.isDirectory()) return 'directory'
  if (dirent.isFile()) return 'file'
  if (!dirent.isSymbolicLink()) return null
  const stats = await lstat(target).catch(() => null)
  if (stats === null || stats.isSymbolicLink()) return null
  return stats.isDirectory() ? 'directory' : stats.isFile() ? 'file' : null
}

/** `null` when the folder cannot be listed, or is no longer the real folder it was. */
async function list(context: GuardContext, path: WorkspacePath): Promise<Dirent[] | null> {
  try {
    const directory = await resolveExisting(context, path)
    return directory.ok ? await readdir(directory.value, { withFileTypes: true }) : null
  } catch (error) {
    // Without its root there is nothing to search; a folder further down is only left out.
    if (path === '') throw error
    return null
  }
}

/** Yields workspace paths, a folder's files before its subfolders. Throws if the root is gone. */
export async function* walkFiles(
  context: GuardContext,
  filters: WalkFilters,
): AsyncGenerator<WorkspacePath> {
  const pending: WorkspacePath[] = ['']
  for (let index = 0; index < pending.length; index += 1) {
    const parent = pending[index] ?? ''
    const entries = await list(context, parent)
    if (entries === null) {
      if (parent === '') throw new Error('The workspace folder cannot be searched.')
      continue
    }
    for (const dirent of entries) {
      const { name } = dirent
      // Also rejects `.git`.
      if (entryNameProblem(name) !== null) continue
      const path = parent === '' ? name : `${parent}/${name}`
      if (!isWorkspacePath(path)) continue
      const target = join(context.root, ...path.split('/'))
      if (isInsideOrEqual(target, context.protectedDirectory)) continue
      const kind = await kindOf(dirent, target)
      if (kind === null || filters.exclude?.(path)) continue
      if (kind === 'directory') {
        if (!IGNORED.has(name.toLowerCase())) pending.push(path)
      } else if (filters.include === null || filters.include(path)) {
        yield path
      }
    }
  }
}
