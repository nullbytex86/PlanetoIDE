/**
 * `workspace-state.json`: recent folders and their sessions. Pure module (no electron). The file
 * holds absolute paths, so it stays in main.
 */
import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute } from 'node:path'
import type { WorkspaceSession } from '@shared/types'
import { WORKSPACE_LIMITS } from '@shared/workspace-protocol'
import { createSerialQueue } from '../core/serial-queue'
import { errorCode } from './fs-errors'
import { EMPTY_SESSION, hasExactKeys, isWorkspaceSession } from './session'

export interface FolderRecord {
  readonly id: string
  /** `realpath` of the folder. */
  readonly path: string
  /** Epoch milliseconds. */
  readonly lastOpenedAt: number
  readonly session: WorkspaceSession
}

export interface WorkspaceStateData {
  readonly version: 1
  readonly lastFolderId: string | null
  /** Most recent first. */
  readonly folders: readonly FolderRecord[]
}

const EMPTY_STATE: WorkspaceStateData = { version: 1, lastFolderId: null, folders: [] }

function isFolderRecord(value: unknown): value is FolderRecord {
  if (!hasExactKeys(value, ['id', 'path', 'lastOpenedAt', 'session'])) return false
  return (
    typeof value.id === 'string' &&
    value.id.length >= 1 &&
    value.id.length <= 64 &&
    typeof value.path === 'string' &&
    isAbsolute(value.path) &&
    typeof value.lastOpenedAt === 'number' &&
    Number.isFinite(value.lastOpenedAt) &&
    isWorkspaceSession(value.session)
  )
}

/** Anything that is not entirely valid counts as no state at all. */
export function parseState(json: string): WorkspaceStateData {
  let value: unknown
  try {
    value = JSON.parse(json)
  } catch {
    return EMPTY_STATE
  }
  if (!hasExactKeys(value, ['version', 'lastFolderId', 'folders'])) return EMPTY_STATE
  const { version, lastFolderId, folders } = value
  if (
    version !== 1 ||
    (lastFolderId !== null && typeof lastFolderId !== 'string') ||
    !Array.isArray(folders) ||
    folders.length > WORKSPACE_LIMITS.recentFolders ||
    !folders.every(isFolderRecord)
  ) {
    return EMPTY_STATE
  }
  return { version, lastFolderId, folders }
}

export interface StateFile {
  read(): Promise<WorkspaceStateData>
  /** Makes `path` the most recent and the last folder; keeps the id and session it had. */
  remember(path: string): Promise<FolderRecord>
  saveSession(folderId: string, session: WorkspaceSession): Promise<void>
  clearLastFolder(): Promise<void>
}

export function createStateFile(filePath: string): StateFile {
  const queue = createSerialQueue()
  let cached: WorkspaceStateData | null = null

  const load = async (): Promise<WorkspaceStateData> => {
    if (cached === null) {
      // Any other failure is thrown and nothing is cached, so that a file which only could not be
      // read for the moment is not replaced by an empty state.
      cached = await readFile(filePath, 'utf8').then(parseState, (error: unknown) => {
        if (errorCode(error) === 'ENOENT') return EMPTY_STATE
        throw error
      })
    }
    return cached
  }

  /** Atomic: a crash leaves either the old file or the new one. */
  const store = async (state: WorkspaceStateData): Promise<void> => {
    cached = state
    const temporary = `${filePath}.tmp`
    await mkdir(dirname(filePath), { recursive: true })
    try {
      await writeFile(temporary, JSON.stringify(state), { flush: true })
      await rename(temporary, filePath)
    } finally {
      await rm(temporary, { force: true }).catch(() => undefined)
    }
  }

  return {
    read: () => queue(load),

    remember: (path) =>
      queue(async () => {
        const state = await load()
        const isSame = (folder: FolderRecord): boolean =>
          folder.path.toLowerCase() === path.toLowerCase()
        const previous = state.folders.find(isSame)
        const record: FolderRecord = {
          id: previous?.id ?? randomUUID(),
          path,
          lastOpenedAt: Date.now(),
          session: previous?.session ?? EMPTY_SESSION,
        }
        const others = state.folders.filter((folder) => !isSame(folder))
        await store({
          version: 1,
          lastFolderId: record.id,
          folders: [record, ...others].slice(0, WORKSPACE_LIMITS.recentFolders),
        })
        return record
      }),

    saveSession: (folderId, session) =>
      queue(async () => {
        const state = await load()
        if (!state.folders.some((folder) => folder.id === folderId)) return
        await store({
          ...state,
          folders: state.folders.map((folder) =>
            folder.id === folderId ? { ...folder, session } : folder,
          ),
        })
      }),

    clearLastFolder: () =>
      queue(async () => {
        const state = await load()
        if (state.lastFolderId !== null) await store({ ...state, lastFolderId: null })
      }),
  }
}
