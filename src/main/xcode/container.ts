/** Finds the Xcode project of a folder by its name only; nothing in it is read. */
import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import type { WorkspacePath } from '@shared/types'

const SKIPPED = new Set(['node_modules', 'Pods', 'build', 'DerivedData', 'Carthage'])
const CONTAINER = /\.(xcworkspace|xcodeproj)$/

/** Real directories only: a link could lead out of the folder. */
async function directoriesOf(path: string): Promise<readonly string[]> {
  try {
    const entries = await readdir(path, { withFileTypes: true })
    return entries
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
      .map((entry) => entry.name)
      .sort()
  } catch {
    return []
  }
}

/** A workspace also holds the packages of its project (CocoaPods), so it comes first. */
const containerIn = (names: readonly string[]): string | undefined =>
  names.find((name) => name.endsWith('.xcworkspace')) ??
  names.find((name) => name.endsWith('.xcodeproj'))

/** Looks in the folder itself, then one level deeper (`ios/`). */
export async function findContainer(root: string): Promise<WorkspacePath | null> {
  const names = await directoriesOf(root)
  const own = containerIn(names)
  if (own !== undefined) return own
  for (const name of names) {
    if (SKIPPED.has(name) || CONTAINER.test(name)) continue
    const inner = containerIn(await directoriesOf(join(root, name)))
    if (inner !== undefined) return `${name}/${inner}`
  }
  return null
}
