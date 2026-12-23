/**
 * Unsaved editor buffers, kept on disk so that they survive a crash. One file per folder, named by
 * the folder's stable id. Pure module (no electron).
 */
import { randomUUID } from 'node:crypto'
import { rmSync } from 'node:fs'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { isBufferBackup, type BufferBackup } from '@shared/app'
import { createSerialQueue } from '../core/serial-queue'

export const BACKUP_DIRECTORY = 'backups'

export interface BackupStore {
  load(folderId: string): Promise<BufferBackup[]>
  /** Replaces what is kept for the folder; an empty list removes it. */
  save(folderId: string, backups: readonly BufferBackup[]): Promise<void>
  /** Synchronous: the process may end right after. */
  discard(folderId: string): void
}

export function createBackupStore(userDataDirectory: string): BackupStore {
  const directory = join(userDataDirectory, BACKUP_DIRECTORY)
  const fileOf = (folderId: string) => join(directory, `${folderId.replace(/[^\w-]/g, '_')}.json`)
  const queue = createSerialQueue()
  /** Raised by `discard`, so that a write that was under way does not bring the file back. */
  const discarded = new Map<string, number>()
  const epochOf = (folderId: string) => discarded.get(folderId) ?? 0

  return {
    load: (folderId) =>
      queue(async () => {
        try {
          const parsed: unknown = JSON.parse(await readFile(fileOf(folderId), 'utf8'))
          return Array.isArray(parsed) ? parsed.filter(isBufferBackup) : []
        } catch {
          // None, or one that cannot be read.
          return []
        }
      }),
    save: (folderId, backups) => {
      const epoch = epochOf(folderId)
      return queue(async () => {
        if (epoch !== epochOf(folderId)) return
        const file = fileOf(folderId)
        if (backups.length === 0) {
          await rm(file, { force: true })
          return
        }
        await mkdir(directory, { recursive: true })
        // Written aside and renamed: a crash never leaves half a file.
        const temporary = `${file}.${randomUUID()}.tmp`
        await writeFile(temporary, JSON.stringify(backups), 'utf8')
        if (epoch !== epochOf(folderId)) await rm(temporary, { force: true })
        else await rename(temporary, file)
      })
    },
    discard: (folderId) => {
      discarded.set(folderId, epochOf(folderId) + 1)
      rmSync(fileOf(folderId), { force: true })
    },
  }
}
