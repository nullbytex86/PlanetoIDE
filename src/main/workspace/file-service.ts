/**
 * File operations inside an opened folder. Pure module (no electron). Every function goes through
 * the path guard; unexpected Node errors are thrown and mapped by the caller (`fsFailure`).
 * Callers serialise the mutating ones.
 */
import { createHash, randomBytes } from 'node:crypto'
import type { Stats } from 'node:fs'
import {
  access,
  chmod,
  constants,
  link,
  lstat,
  mkdir,
  open,
  readdir,
  readFile,
  rename,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type {
  DirectoryEntry,
  DirectoryListing,
  FileVersion,
  OperationResult,
  PickedSavePath,
  TextFile,
  WorkspacePath,
  WriteFileOutcome,
  WriteFileRequest,
} from '@shared/types'
import { entryNameProblem, isWorkspacePath, WORKSPACE_LIMITS } from '@shared/workspace-protocol'
import { failure, success } from '../core/ipc-guard'
import { errorCode } from './fs-errors'
import {
  containsProtected,
  isInsideOrEqual,
  resolveExisting,
  resolveTarget,
  type GuardContext,
} from './path-guard'
import { decodeText, encodeText } from './text-codec'

export const TEMP_SUFFIX = '.planeto-tmp'

const tooLarge = () => failure('TOO_LARGE', 'The file is larger than 5 MB.')
const notAFile = () => failure('UNSUPPORTED_CONTENT', 'This is not a regular file.')
const alreadyExists = () =>
  failure('ALREADY_EXISTS', 'A file or folder with that name already exists.')

function versionOf(bytes: Uint8Array): FileVersion {
  return createHash('sha256').update(bytes).digest('hex')
}

async function statOrNull(path: string): Promise<Stats | null> {
  try {
    return await lstat(path)
  } catch (error) {
    if (errorCode(error) === 'ENOENT') return null
    throw error
  }
}

// ---------------------------------------------------------------------------
// Listing and reading
// ---------------------------------------------------------------------------

const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' })

function compareEntries(first: DirectoryEntry, second: DirectoryEntry): number {
  if (first.kind !== second.kind) return first.kind === 'directory' ? -1 : 1
  return collator.compare(first.name, second.name)
}

export async function listDirectory(
  context: GuardContext,
  path: WorkspacePath,
  limit: number = WORKSPACE_LIMITS.directoryEntries,
): Promise<OperationResult<DirectoryListing>> {
  const directory = await resolveExisting(context, path)
  if (!directory.ok) return directory

  const entries: DirectoryEntry[] = []
  for (const dirent of await readdir(directory.value, { withFileTypes: true })) {
    const { name } = dirent
    if (entryNameProblem(name) !== null) continue
    if (dirent.isDirectory()) entries.push({ name, kind: 'directory', isLink: false })
    else if (dirent.isFile()) entries.push({ name, kind: 'file', isLink: false })
    else if (dirent.isSymbolicLink()) {
      // Windows reports every reparse point as a link, also cloud placeholders: `lstat` knows.
      const stats = await statOrNull(join(directory.value, name)).catch(() => null)
      if (stats === null) continue
      const isLink = stats.isSymbolicLink()
      // A link is not followed, so its kind stays unknown and it is listed as a file.
      entries.push({ name, kind: !isLink && stats.isDirectory() ? 'directory' : 'file', isLink })
    }
  }
  entries.sort(compareEntries)
  return success({ entries: entries.slice(0, limit), isTruncated: entries.length > limit })
}

export async function readTextFile(
  context: GuardContext,
  path: WorkspacePath,
): Promise<OperationResult<TextFile>> {
  const target = await resolveExisting(context, path)
  if (!target.ok) return target

  // Checked before opening: a pipe or device must never be read.
  const stats = await stat(target.value)
  if (!stats.isFile()) return notAFile()
  if (stats.size > WORKSPACE_LIMITS.fileBytes) return tooLarge()
  const bytes = await readFile(target.value)
  if (bytes.length > WORKSPACE_LIMITS.fileBytes) return tooLarge()

  const decoded = decodeText(bytes)
  if (decoded === null) {
    return failure('UNSUPPORTED_CONTENT', 'The file is binary or is not valid UTF-8 text.')
  }
  const isReadOnly = await access(target.value, constants.W_OK).then(
    () => false,
    () => true,
  )
  return success({ ...decoded, version: versionOf(bytes), isReadOnly })
}

// ---------------------------------------------------------------------------
// Writing
// ---------------------------------------------------------------------------

interface DiskFile {
  readonly version: FileVersion
  readonly mode: number
}

/** `null` when there is no file; `'other'` when something else has the name. */
async function diskFile(target: string): Promise<DiskFile | 'other' | null> {
  const stats = await statOrNull(target)
  if (stats === null) return null
  if (!stats.isFile()) return 'other'
  // Too large to hash on every write; it cannot equal a version issued by `readTextFile`.
  const version =
    stats.size > WORKSPACE_LIMITS.fileBytes
      ? `stat:${stats.size}:${stats.mtimeMs}`
      : versionOf(await readFile(target))
  return { version, mode: stats.mode }
}

/** What "Save As" would write over. Nothing is written. */
export async function inspectSaveTarget(
  context: GuardContext,
  path: WorkspacePath,
): Promise<OperationResult<PickedSavePath>> {
  const resolved = await resolveTarget(context, path)
  if (!resolved.ok) return resolved
  const existing = await diskFile(resolved.value.target)
  if (existing === 'other') return alreadyExists()
  return success({ path, existingVersion: existing?.version ?? null })
}

const conflict = (diskVersion: FileVersion | null): OperationResult<WriteFileOutcome> =>
  success({ status: 'conflict', diskVersion })

/** Creates a new file. A failure leaves nothing behind, and never removes a file it did not create. */
async function writeDurably(path: string, bytes: Uint8Array): Promise<void> {
  const handle = await open(path, 'wx')
  try {
    try {
      await handle.writeFile(bytes)
      await handle.sync()
    } finally {
      await handle.close()
    }
  } catch (error) {
    await rm(path, { force: true }).catch(() => undefined)
    throw error
  }
}

/** Creates `target` from `temporary` without ever replacing an existing file. */
async function publishNew(temporary: string, target: string, bytes: Uint8Array): Promise<void> {
  try {
    await link(temporary, target)
  } catch (error) {
    if (errorCode(error) === 'EEXIST') throw error
    // FAT, exFAT and some network shares have no hard links.
    await writeDurably(target, bytes)
  }
}

/**
 * Keeps the "downloaded from the Internet" mark (an NTFS alternate data stream) on a replaced
 * file. Never fails the save: FAT and some network shares have no such streams.
 */
async function copyZoneIdentifier(source: string, destination: string): Promise<void> {
  const stream = ':Zone.Identifier'
  try {
    await writeFile(`${destination}${stream}`, await readFile(`${source}${stream}`))
  } catch (error) {
    // `ENOENT`: the file has no mark. Only the code is logged: messages contain paths.
    const code = errorCode(error)
    if (code !== 'ENOENT') console.warn('The Zone.Identifier stream was not kept', code)
  }
}

/** Antivirus and indexing services hold files open for a moment. */
const RENAME_RETRY_DELAYS_MS = [20, 50, 100, 200] as const

export async function writeTextFile(
  context: GuardContext,
  request: WriteFileRequest,
): Promise<OperationResult<WriteFileOutcome>> {
  const { path, content, eol, hasBom, expectedVersion } = request
  const bytes = encodeText(content, eol, hasBom)
  if (bytes.length > WORKSPACE_LIMITS.fileBytes) return tooLarge()

  let resolved
  try {
    resolved = await resolveTarget(context, path)
  } catch (error) {
    // The containing folder is gone, and the file with it.
    const code = errorCode(error)
    if (expectedVersion !== null && (code === 'ENOENT' || code === 'ENOTDIR')) return conflict(null)
    throw error
  }
  if (!resolved.ok) return resolved
  const { target } = resolved.value

  const before = await diskFile(target)
  if (before === 'other') return alreadyExists()
  if ((before?.version ?? null) !== expectedVersion) return conflict(before?.version ?? null)
  if (before !== null) {
    try {
      await access(target, constants.W_OK)
    } catch {
      return failure('PERMISSION_DENIED', 'The file is read-only.')
    }
  }

  const temporary = join(dirname(target), `.${randomBytes(8).toString('hex')}${TEMP_SUFFIX}`)
  try {
    await writeDurably(temporary, bytes)
    if (before !== null) {
      if (process.platform === 'win32') await copyZoneIdentifier(target, temporary)
      else await chmod(temporary, before.mode & 0o777)
    }

    for (let attempt = 0; ; attempt += 1) {
      // Checked again right before replacing: another program may have written meanwhile.
      const current = await diskFile(target)
      if (current === 'other') return alreadyExists()
      if ((current?.version ?? null) !== expectedVersion) return conflict(current?.version ?? null)
      try {
        if (expectedVersion === null) await publishNew(temporary, target, bytes)
        else await rename(temporary, target)
        break
      } catch (error) {
        const code = errorCode(error)
        if (expectedVersion === null && code === 'EEXIST') {
          const winner = await diskFile(target)
          if (winner === 'other' || winner === null) return alreadyExists()
          return conflict(winner.version)
        }
        const delay = RENAME_RETRY_DELAYS_MS[attempt]
        if ((code !== 'EPERM' && code !== 'EBUSY') || delay === undefined) throw error
        await new Promise((done) => setTimeout(done, delay))
      }
    }
  } finally {
    // Only ever our own temporary file; gone already after a rename.
    await rm(temporary, { force: true }).catch(() => undefined)
  }
  return success({ status: 'saved', version: versionOf(bytes) })
}

// ---------------------------------------------------------------------------
// Creating and renaming
// ---------------------------------------------------------------------------

export async function createFile(
  context: GuardContext,
  path: WorkspacePath,
): Promise<OperationResult> {
  const resolved = await resolveTarget(context, path)
  if (!resolved.ok) return resolved
  if (resolved.value.exists) return alreadyExists()
  await writeFile(resolved.value.target, '', { flag: 'wx' })
  return success()
}

export async function createDirectory(
  context: GuardContext,
  path: WorkspacePath,
): Promise<OperationResult> {
  const resolved = await resolveTarget(context, path)
  if (!resolved.ok) return resolved
  if (resolved.value.exists) return alreadyExists()
  await mkdir(resolved.value.target)
  return success()
}

async function isSameEntry(first: string, second: string): Promise<boolean> {
  const [a, b] = await Promise.all([
    lstat(first, { bigint: true }),
    lstat(second, { bigint: true }),
  ])
  return a.dev === b.dev && a.ino === b.ino
}

export async function renameEntry(
  context: GuardContext,
  path: WorkspacePath,
  newName: string,
): Promise<OperationResult<WorkspacePath>> {
  if (path === '' || entryNameProblem(newName) !== null) {
    return failure('INVALID_ARGUMENT', 'The name is not valid.')
  }
  const source = await resolveExisting(context, path)
  if (!source.ok) return source

  const separator = path.lastIndexOf('/')
  const newPath = separator < 0 ? newName : `${path.slice(0, separator)}/${newName}`
  if (!isWorkspacePath(newPath)) return failure('INVALID_ARGUMENT', 'The new path is too long.')

  const destination = join(dirname(source.value), newName)
  // The new name must not lead into `userData`, and neither end may contain it.
  if (
    isInsideOrEqual(destination, context.protectedDirectory) ||
    containsProtected(context, source.value) ||
    containsProtected(context, destination)
  ) {
    return failure('PERMISSION_DENIED', 'This folder is used by PlanetoIDE and cannot be moved.')
  }

  // `rename` replaces an existing file on Windows, so the destination is checked first.
  if ((await statOrNull(destination)) !== null) {
    const isCaseChange =
      destination.toLowerCase() === source.value.toLowerCase() &&
      (await isSameEntry(source.value, destination))
    if (!isCaseChange) return alreadyExists()
  }
  await rename(source.value, destination)
  return success(newPath)
}

/** The absolute path of an entry that may be moved to the Recycle Bin. */
export async function resolveForTrash(
  context: GuardContext,
  path: WorkspacePath,
): Promise<OperationResult<string>> {
  if (path === '') return failure('INVALID_ARGUMENT', 'The path is not valid.')
  const target = await resolveExisting(context, path)
  if (target.ok && containsProtected(context, target.value)) {
    return failure('PERMISSION_DENIED', 'This folder is used by PlanetoIDE and cannot be moved.')
  }
  return target
}
