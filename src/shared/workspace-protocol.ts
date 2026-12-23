/**
 * Workspace limits and lexical path rules. Pure functions, no dependencies.
 * FROZEN: change only through a CONTRACT CHANGE REQUEST.
 *
 * Main enforces these on every request; the renderer uses them only for early feedback. They say
 * nothing about the disk: main must additionally check the real path against links and junctions.
 */
import type { WorkspacePath } from './types'

export const WORKSPACE_LIMITS = {
  /** Largest file that can be opened or saved, in bytes on disk. */
  fileBytes: 5 * 1024 * 1024,
  /** Entries returned for one folder. */
  directoryEntries: 5000,
  /** UTF-16 units of a whole workspace path. */
  pathLength: 1024,
  pathDepth: 64,
  /** UTF-16 units of one name, as on NTFS. */
  nameLength: 255,
  sessionOpenPaths: 50,
  sessionExpandedPaths: 500,
  recentFolders: 10,
  /** Paths in one `changed` event; more become `overflow`. */
  changePaths: 500,
  /** Highest accepted unsaved count. */
  unsavedCount: 100_000,
} as const

/** Windows resolves these names to devices in any folder, with or without an extension. */
const RESERVED_DEVICE_NAME = /^(con|prn|aux|nul|conin\$|conout\$|(com|lpt)[\d¹²³])\s*(\.|$)/i
const FORBIDDEN_CHARACTER = /[<>:"/\\|?*]/

/** Why `name` cannot name a file or folder, as UI text; `null` when it can. */
export function entryNameProblem(name: string): string | null {
  if (name === '') return 'Enter a name.'
  if (name.length > WORKSPACE_LIMITS.nameLength) return 'The name is too long.'
  if (FORBIDDEN_CHARACTER.test(name)) return 'A name cannot contain < > : " / \\ | ? *'
  if (Array.from(name).some((char) => char < ' ')) return 'The name contains control characters.'
  // Also covers `.` and `..`. Windows strips these characters, which would alias another file.
  if (/[. ]$/.test(name)) return 'A name cannot end with a dot or a space.'
  if (RESERVED_DEVICE_NAME.test(name)) return 'This name is reserved by Windows.'
  if (name.toLowerCase() === '.git') return 'The .git folder is managed by Git.'
  return null
}

/** A relative path of an entry inside the workspace. The root (`''`) is not one. */
export function isWorkspacePath(value: unknown): value is WorkspacePath {
  if (typeof value !== 'string' || value.length > WORKSPACE_LIMITS.pathLength) return false
  const segments = value.split('/')
  return (
    segments.length <= WORKSPACE_LIMITS.pathDepth &&
    segments.every((segment) => entryNameProblem(segment) === null)
  )
}
