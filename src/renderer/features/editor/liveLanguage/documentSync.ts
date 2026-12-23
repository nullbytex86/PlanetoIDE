/**
 * Mirrors the open TypeScript and JavaScript documents of one live folder into the language
 * service: full text, debounced, with rising versions. No Monaco here.
 */
import { LANGUAGE_FILE_EXTENSIONS, type PlanetoLanguageApi } from '@shared/language'
import type { OperationResult, WorkspacePath } from '@shared/types'

export const CHANGE_DELAY_MS = 150

export interface SyncedDocument {
  readonly path: WorkspacePath
  readonly content: string
}

export interface DocumentSync {
  /** Call with all open documents whenever one of them changes. */
  update(documents: readonly SyncedDocument[]): void
  /**
   * Sends a waiting change and returns the version the service then has; `null` when the
   * document is not in the service.
   */
  flush(path: WorkspacePath): Promise<number | null>
  dispose(): void
}

export interface DocumentSyncOptions {
  readonly api: Pick<PlanetoLanguageApi, 'openDocument' | 'changeDocument' | 'closeDocument'>
  readonly workspaceId: string
  readonly delayMs?: number
}

interface Entry {
  content: string
  sent: string
  version: number
  /** Refused by the service (too large, too many documents): opened again when that may help. */
  isRejected: boolean
  timer: ReturnType<typeof setTimeout> | undefined
  last: Promise<void>
}

export function isLanguagePath(path: WorkspacePath): boolean {
  const lower = path.toLowerCase()
  return LANGUAGE_FILE_EXTENSIONS.some((extension) => lower.endsWith(extension))
}

export function createDocumentSync(options: DocumentSyncOptions): DocumentSync {
  const { api, workspaceId, delayMs = CHANGE_DELAY_MS } = options
  const entries = new Map<WorkspacePath, Entry>()
  /** Never repeated, so that a reopened document cannot match an old request. */
  let nextVersion = 1

  const track = (entry: Entry, request: Promise<OperationResult>): void => {
    const { version } = entry
    const settle = (isRejected: boolean): void => {
      // A newer message has its own answer.
      if (entry.version === version) entry.isRejected = isRejected
    }
    entry.last = request.then(
      (result) => settle(!result.ok),
      () => settle(true),
    )
  }

  const send = (path: WorkspacePath, entry: Entry, kind: 'open' | 'change'): void => {
    clearTimeout(entry.timer)
    entry.timer = undefined
    entry.sent = entry.content
    entry.version = nextVersion
    nextVersion += 1
    entry.isRejected = false
    const document = { path, version: entry.version, content: entry.content }
    track(
      entry,
      kind === 'open'
        ? api.openDocument(workspaceId, document)
        : api.changeDocument(workspaceId, document),
    )
  }

  const sendPending = (path: WorkspacePath, entry: Entry): void => {
    if (entry.isRejected) return
    if (entry.content !== entry.sent) send(path, entry, 'change')
  }

  return {
    update(documents) {
      const open = new Set<WorkspacePath>()
      for (const { path, content } of documents) {
        if (!isLanguagePath(path)) continue
        open.add(path)
        const entry = entries.get(path)
        if (!entry) {
          const created: Entry = {
            content,
            sent: content,
            version: 0,
            isRejected: false,
            timer: undefined,
            last: Promise.resolve(),
          }
          entries.set(path, created)
          send(path, created, 'open')
        } else if (entry.content !== content) {
          entry.content = content
          if (entry.isRejected) {
            send(path, entry, 'open')
          } else {
            clearTimeout(entry.timer)
            entry.timer = setTimeout(() => sendPending(path, entry), delayMs)
          }
        }
      }
      let hasClosed = false
      for (const [path, entry] of entries) {
        if (open.has(path)) continue
        clearTimeout(entry.timer)
        entries.delete(path)
        if (!entry.isRejected) {
          hasClosed = true
          void api.closeDocument(workspaceId, path)
        }
      }
      if (!hasClosed) return
      // A closed document frees a place for one that was refused.
      for (const [path, entry] of entries) if (entry.isRejected) send(path, entry, 'open')
    },

    async flush(path) {
      const entry = entries.get(path)
      if (!entry) return null
      sendPending(path, entry)
      const { version } = entry
      await entry.last
      return entries.get(path) === entry && !entry.isRejected ? version : null
    },

    dispose() {
      for (const entry of entries.values()) clearTimeout(entry.timer)
      entries.clear()
    },
  }
}
