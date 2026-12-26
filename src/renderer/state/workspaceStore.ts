/**
 * Workspace state shared by the explorer, search, editor and status bar. Memory only.
 *
 * `project.source` alone decides between the live folder (disk access through `planeto`) and the
 * bundled demo. After every `await` the project generation is compared, so that late results of a
 * folder that is no longer open are dropped.
 */
import type {
  DocumentDiskState,
  EditorDocument,
  FileVersion,
  OpenedWorkspace,
  OperationError,
  OperationErrorCode,
  OperationResult,
  RecentFolder,
  TextFile,
  TextPosition,
  TextRange,
  WorkspaceChange,
  WorkspacePath,
  WorkspaceSession,
  WorkspaceState,
} from '@shared/types'
import type { ProjectContent } from '@shared/mobile'
import { BACKUP_LIMITS, type BufferBackup } from '@shared/app'
import { entryNameProblem, isWorkspacePath, WORKSPACE_LIMITS } from '@shared/workspace-protocol'
import { create } from 'zustand'
import { DEMO_EXPANDED_PATHS, MAIN_DOCUMENT_PATH, workspaceService } from '../mocks/workspace'
import { languageForName } from '../services/languages'
import { isDesktop, planeto } from '../services/planeto'
import {
  directoriesOf,
  findNode,
  isWithin,
  joinPath,
  movePath,
  nameOf,
  nodesFromListing,
  parentOf,
  removeNode,
  renameNodes,
  updateDirectory,
} from '../services/workspaceTree'
import { polishCount, tr } from '../i18n/tr'
import { useSettingsStore } from './settingsStore'

/** A request to the editor to show and select a range, e.g. a search result. */
export interface RevealRequest {
  readonly path: WorkspacePath
  readonly range: TextRange
  /** Differs for every request, so that repeating one is noticed. */
  readonly requestId: number
}

export type SaveStatus = 'saved' | 'conflict'

export interface WorkspaceStore extends WorkspaceState {
  readonly status: 'idle' | 'loading' | 'ready' | 'error'
  /** Why loading failed; `null` otherwise. */
  readonly errorMessage: string | null
  readonly revealRequest: RevealRequest | null
  /** A message that does not belong to one action, e.g. a session that could not be restored. */
  readonly notice: string | null
  readonly recentFolders: readonly RecentFolder[]
  /** Saves that are queued or running. */
  readonly savingPaths: readonly WorkspacePath[]
  /** The root folder has more entries than `WORKSPACE_LIMITS.directoryEntries`. */
  readonly isRootTruncated: boolean
  /** True while the project is being replaced: edits made now would be dropped with it. */
  readonly isSwitching: boolean

  /** Loads the project once; later calls do nothing unless the previous load failed. */
  load(): Promise<void>
  toggleExpanded(path: WorkspacePath): void
  select(path: WorkspacePath | null): void
  /** Opens (or activates) a document. The result says why a file cannot be opened. */
  openDocument(path: WorkspacePath): Promise<OperationResult>
  /** Discards unsaved changes: ask the user first when the document is dirty. */
  closeDocument(path: WorkspacePath): void
  /** Ignored unless the document is open. */
  setActiveDocument(path: WorkspacePath): void
  /** Ignored for closed and read-only documents and for unchanged content. */
  updateContent(path: WorkspacePath, content: string): void
  setCursor(position: TextPosition | null): void
  /** Opens the document and publishes a `revealRequest` for the editor. */
  revealRange(path: WorkspacePath, range: TextRange): Promise<OperationResult>
  /** Called by the editor once it has handled the request. */
  clearReveal(requestId: number): void
  dismissNotice(): void

  /** Asks about unsaved changes first. `CANCELLED`: the user backed out, nothing changed. */
  openFolder(): Promise<OperationResult>
  openRecent(recentId: string): Promise<OperationResult>
  /** Main creates the folder the user names, then it opens like with `openFolder`. */
  /** With platforms the new folder gets the template of a mobile app. */
  createProject(name: string, content: ProjectContent): Promise<OperationResult>
  /** Asks for a file of the open folder and opens it. `NOT_AVAILABLE` in the demo. */
  openFile(): Promise<OperationResult>
  /** Returns to the demo project. */
  closeFolder(): Promise<OperationResult>

  /** Never overwrites outside changes: answers `conflict` and updates `disk.diskVersion`. */
  saveDocument(path: WorkspacePath): Promise<OperationResult<SaveStatus>>
  /** After the user decided: writes over the last seen `diskVersion`; recreates a deleted file. */
  overwriteDocument(path: WorkspacePath): Promise<OperationResult<SaveStatus>>
  /** After the user decided: drops the edits and reads the file again. */
  reloadDocument(path: WorkspacePath): Promise<OperationResult>
  /**
   * Asks where, writes the content of `path` there and opens that file; `path` itself keeps its
   * state. Never rejects: a failure is put into `notice`, backing out changes nothing.
   */
  saveDocumentAs(path: WorkspacePath): Promise<void>
  /** Tries every dirty document; returns the paths that are still not saved. */
  saveAll(): Promise<{ readonly unsaved: readonly WorkspacePath[] }>

  /** `parentPath === ''` is the root. Returns the new path; does not open the file. */
  createFile(parentPath: WorkspacePath, name: string): Promise<OperationResult<WorkspacePath>>
  createDirectory(parentPath: WorkspacePath, name: string): Promise<OperationResult<WorkspacePath>>
  renameEntry(path: WorkspacePath, newName: string): Promise<OperationResult<WorkspacePath>>
  /** Main asks for confirmation; `CANCELLED` is not an error to show. */
  trashEntry(path: WorkspacePath): Promise<OperationResult>
  /** Reads the loaded folders again and checks the open documents. */
  refresh(): Promise<void>
}

const SESSION_DELAY = 300
const BACKUP_DELAY = 1000
const PARALLEL_READS = 4

const OPENED: OperationResult = { ok: true, value: undefined }

function failure<T>(code: OperationErrorCode, message: string): OperationResult<T> {
  return { ok: false, error: { code, message } }
}

const failed = <T>(error: OperationError): OperationResult<T> => ({ ok: false, error })
const stale = <T>() => failure<T>('STALE_WORKSPACE', tr('The folder is no longer open.'))
const notInDemo = <T>() =>
  failure<T>('NOT_AVAILABLE', tr('Not available in the demo project: nothing is written to disk.'))
const notOpen = <T>() => failure<T>('NOT_FOUND', tr('The file is not open.'))
const notText = <T>(name: string) =>
  failure<T>(
    'UNSUPPORTED_CONTENT',
    tr('{0} cannot be opened: it is a link or not a text file.', name),
  )

/** A rejected IPC call becomes a result, like every other expected failure. */
async function call<T>(operation: () => Promise<OperationResult<T>>): Promise<OperationResult<T>> {
  try {
    return await operation()
  } catch {
    return failure('INTERNAL', tr('The desktop app did not respond.'))
  }
}

function ancestorsOf(path: WorkspacePath): WorkspacePath[] {
  const parts = path.split('/').slice(0, -1)
  return parts.map((_, index) => parts.slice(0, index + 1).join('/'))
}

function activated(
  state: WorkspaceStore,
  path: WorkspacePath,
  openDocuments: readonly EditorDocument[] = state.openDocuments,
): Partial<WorkspaceStore> {
  const collapsed = ancestorsOf(path).filter((parent) => !state.expandedPaths.includes(parent))
  return {
    openDocuments,
    activeDocumentPath: path,
    selectedPath: path,
    expandedPaths: collapsed.length ? [...state.expandedPaths, ...collapsed] : state.expandedPaths,
    cursor: state.activeDocumentPath === path ? state.cursor : null,
  }
}

function closed(state: WorkspaceStore, path: WorkspacePath): Partial<WorkspaceStore> {
  const index = state.openDocuments.findIndex((document) => document.path === path)
  if (index < 0) return {}
  const openDocuments = state.openDocuments.filter((document) => document.path !== path)
  const revealRequest = state.revealRequest?.path === path ? null : state.revealRequest
  if (state.activeDocumentPath !== path) return { openDocuments, revealRequest }
  const neighbour = openDocuments[index] ?? openDocuments[index - 1]
  return {
    openDocuments,
    revealRequest,
    activeDocumentPath: neighbour?.path ?? null,
    cursor: null,
  }
}

function liveDocument(path: WorkspacePath, file: TextFile): EditorDocument | null {
  const name = nameOf(path)
  const languageId = languageForName(name)
  if (languageId === null) return null
  const { content, version, eol, hasBom, hasMixedEol, isReadOnly } = file
  return {
    path,
    name,
    languageId,
    content,
    isDirty: false,
    isReadOnly,
    source: 'live',
    disk: { baseVersion: version, diskVersion: version, eol, hasBom, hasMixedEol },
  }
}

function sessionOf(state: WorkspaceStore): WorkspaceSession {
  const openPaths = state.openDocuments
    .map((document) => document.path)
    .filter(isWorkspacePath)
    .slice(0, WORKSPACE_LIMITS.sessionOpenPaths)
  const active = state.activeDocumentPath
  return {
    expandedPaths: state.expandedPaths
      .filter(isWorkspacePath)
      .slice(0, WORKSPACE_LIMITS.sessionExpandedPaths),
    openPaths,
    activePath: active !== null && openPaths.includes(active) ? active : null,
  }
}

/** Content as last read or saved, per open document. */
const savedContent = new Map<WorkspacePath, string>()
const listings = new Map<WorkspacePath, { again: boolean; promise: Promise<OperationResult> }>()
const pendingSaves = new Map<WorkspacePath, number>()

let generation = 0
let loading: Promise<void> | null = null
let lastRequestId = 0
let restoring = false
let queue: Promise<unknown> = Promise.resolve()
let sessionTimer: ReturnType<typeof setTimeout> | undefined
let sessionKey = ''
let backupTimer: ReturnType<typeof setTimeout> | undefined
/** What main was last given; `null`: nothing for this folder yet. */
let backupSent: readonly BufferBackup[] | null = null

/** Saving, reloading, renaming, deleting and checking against the disk run one at a time. */
function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const result = queue.then(task)
  queue = result.catch(() => undefined)
  return result
}

export const useWorkspaceStore = create<WorkspaceStore>()((set, get, store) => {
  const documentAt = (path: WorkspacePath) =>
    get().openDocuments.find((document) => document.path === path)

  const patchDocument = (path: WorkspacePath, patch: Partial<EditorDocument>): void =>
    set((state) => ({
      openDocuments: state.openDocuments.map((document) =>
        document.path === path ? { ...document, ...patch } : document,
      ),
    }))

  const patchDisk = (path: WorkspacePath, patch: Partial<DocumentDiskState>): void => {
    const disk = documentAt(path)?.disk
    if (!disk) return
    if (Object.entries(patch).every(([key, value]) => disk[key as keyof typeof disk] === value)) {
      return
    }
    patchDocument(path, { disk: { ...disk, ...patch } })
  }

  const liveId = (): string | null => {
    const project = get().project
    return project?.source === 'live' ? project.id : null
  }

  // --- Loading -------------------------------------------------------------

  const fail = (message: string): void => {
    loading = null
    set({ status: 'error', errorMessage: message })
  }

  const loadDemo = async (): Promise<void> => {
    const started = generation
    set({ status: 'loading', errorMessage: null })
    const [project, tree] = await Promise.all([
      workspaceService.getProject(),
      workspaceService.getTree(),
    ])
    if (started !== generation) return
    if (!project.ok) return fail(project.error.message)
    if (!tree.ok) return fail(tree.error.message)
    set({ project: project.value, tree: tree.value, expandedPaths: DEMO_EXPANDED_PATHS })
    const opened = await get().openDocument(MAIN_DOCUMENT_PATH)
    if (started !== generation) return
    if (!opened.ok) return fail(opened.error.message)
    set({ status: 'ready' })
  }

  /** Forgets the current project; everything in flight for it becomes stale. */
  const reset = (patch: Partial<WorkspaceStore>): void => {
    generation += 1
    // A restore that was in flight for the old project no longer counts.
    restoring = false
    savedContent.clear()
    listings.clear()
    pendingSaves.clear()
    clearTimeout(sessionTimer)
    sessionTimer = undefined
    sessionKey = ''
    clearTimeout(backupTimer)
    backupTimer = undefined
    backupSent = null
    set({
      project: null,
      tree: [],
      expandedPaths: [],
      selectedPath: null,
      openDocuments: [],
      activeDocumentPath: null,
      cursor: null,
      revealRequest: null,
      status: 'loading',
      errorMessage: null,
      notice: null,
      savingPaths: [],
      isRootTruncated: false,
      ...patch,
    })
  }

  const loadDirectory = (path: WorkspacePath, again = false): Promise<OperationResult> => {
    const running = listings.get(path)
    if (running) {
      running.again ||= again
      return running.promise
    }
    const workspaceId = liveId()
    if (workspaceId === null) return Promise.resolve(stale())
    const started = generation
    const listing = { again: false, promise: Promise.resolve<OperationResult>(OPENED) }

    const run = async (): Promise<OperationResult> => {
      set((state) => ({
        tree: updateDirectory(state.tree, path, (node) =>
          node.loadState === 'loaded' ? node : { ...node, loadState: 'loading' },
        ),
      }))
      let result
      do {
        listing.again = false
        result = await call(() => planeto.workspace.listDirectory(workspaceId, path))
        if (started !== generation) return stale()
      } while (listing.again)
      listings.delete(path)

      if (!result.ok) {
        set((state) => ({
          tree: updateDirectory(state.tree, path, (node) => ({
            ...node,
            children: [],
            loadState: 'error',
          })),
        }))
        return failed(result.error)
      }

      const { entries, isTruncated } = result.value
      set((state) => {
        const folder = path === '' ? null : findNode(state.tree, path)
        const previous =
          path === '' ? state.tree : folder?.kind === 'directory' ? folder.children : null
        if (previous === null) return state
        const children = nodesFromListing(path, entries, previous)
        // Folders that are gone are no longer expanded.
        const folders = children.filter((node) => node.kind === 'directory')
        const expandedPaths = isTruncated
          ? state.expandedPaths
          : state.expandedPaths.filter(
              (expanded) =>
                expanded === path ||
                !isWithin(expanded, path) ||
                folders.some((node) => isWithin(expanded, node.path)),
            )
        const pruned =
          expandedPaths.length === state.expandedPaths.length ? state.expandedPaths : expandedPaths
        return path === ''
          ? { tree: children, expandedPaths: pruned, isRootTruncated: isTruncated }
          : {
              expandedPaths: pruned,
              tree: updateDirectory(state.tree, path, (node) => ({
                ...node,
                children,
                isTruncated,
                loadState: 'loaded',
              })),
            }
      })
      await loadExpanded(path)
      return OPENED
    }

    listings.set(path, listing)
    listing.promise = run()
    return listing.promise
  }

  /** Loads the expanded folders under `base` that have never been read. */
  const loadExpanded = async (base: WorkspacePath = ''): Promise<void> => {
    if (liveId() === null) return
    const { tree, expandedPaths } = get()
    const waiting = directoriesOf(tree).filter(
      (node) =>
        node.loadState === 'unloaded' &&
        isWithin(node.path, base) &&
        expandedPaths.includes(node.path),
    )
    await Promise.all(waiting.map((node) => loadDirectory(node.path)))
  }

  const readTabs = async (
    workspaceId: string,
    paths: readonly WorkspacePath[],
  ): Promise<(EditorDocument | null)[]> => {
    const documents = paths.map((): EditorDocument | null => null)
    let next = 0
    const worker = async () => {
      while (next < paths.length) {
        const index = next++
        const path = paths[index] as WorkspacePath
        const result = await call(() => planeto.workspace.readFile(workspaceId, path))
        if (result.ok) documents[index] = liveDocument(path, result.value)
      }
    }
    await Promise.all(Array.from({ length: PARALLEL_READS }, worker))
    return documents
  }

  /** Replaces the current project with a folder main has opened, and restores its session. */
  const adopt = async ({ project, session }: OpenedWorkspace): Promise<OperationResult> => {
    reset({ project, expandedPaths: session.expandedPaths })
    // A pending first load stays the answer of `load()`; this only covers a load that had failed.
    loading ??= Promise.resolve()
    restoring = true
    const started = generation
    const root = await loadDirectory('')
    if (started !== generation) return stale()
    if (!root.ok) {
      restoring = false
      fail(root.error.message)
      return root
    }

    const backups = await loadBackups(project.id)
    if (started !== generation) return stale()
    const paths = [...new Set([...session.openPaths, ...backups.map((backup) => backup.path)])]
    const results = await readTabs(project.id, paths)
    if (started !== generation) return stale()
    for (const document of results) {
      // A file the user opened meanwhile keeps what it has.
      if (document && !documentAt(document.path)) {
        savedContent.set(document.path, document.content)
      }
    }
    const restored = results
      .map((document, index) => recovered(document, backups, paths[index] as WorkspacePath))
      .filter((document) => document !== null)
    set((state) => {
      const openDocuments = [
        // Recovered edits win over a tab opened meanwhile, unless that one was typed into.
        ...restored.map((document) => {
          const open = state.openDocuments.find((tab) => tab.path === document.path)
          return open && (open.isDirty || !document.isDirty) ? open : document
        }),
        ...state.openDocuments.filter((open) => !restored.some((d) => d.path === open.path)),
      ]
      const active =
        state.activeDocumentPath ??
        openDocuments.find((document) => document.path === session.activePath)?.path ??
        openDocuments[0]?.path ??
        null
      const missing = paths.length - restored.length
      return {
        openDocuments,
        activeDocumentPath: active,
        selectedPath: state.selectedPath ?? active,
        status: 'ready',
        notice:
          missing > 0
            ? tr(
                '{0} from the last session could not be reopened.',
                polishCount(missing, 'file') ?? `${missing} ${missing === 1 ? 'file' : 'files'}`,
              )
            : state.notice,
      }
    })
    restoring = false
    scheduleSession(get())
    scheduleBackup(get())
    return OPENED
  }

  const refreshRecent = async (): Promise<void> => {
    if (!isDesktop) return
    const result = await call(() => planeto.workspace.getRecentFolders())
    if (result.ok) set({ recentFolders: result.value })
  }

  // --- Unsaved buffers -------------------------------------------------------

  const loadBackups = async (workspaceId: string): Promise<BufferBackup[]> => {
    const { system } = planeto
    if (!system) return []
    const result = await call(() => system.loadBackups(workspaceId))
    return result.ok ? result.value : []
  }

  const backupsOf = (state: WorkspaceStore): BufferBackup[] => {
    let room: number = BACKUP_LIMITS.totalChars
    const backups: BufferBackup[] = []
    for (const { path, content, isDirty, source, disk } of state.openDocuments) {
      if (!isDirty || source !== 'live' || !disk || !isWorkspacePath(path)) continue
      if (content.length > Math.min(room, WORKSPACE_LIMITS.fileBytes)) continue
      room -= content.length
      const { baseVersion, eol, hasBom } = disk
      backups.push({ path, content, baseVersion, eol, hasBom })
      if (backups.length === BACKUP_LIMITS.files) break
    }
    return backups
  }

  const isSent = (backups: readonly BufferBackup[]): boolean =>
    backupSent !== null &&
    backupSent.length === backups.length &&
    backups.every((backup, index) => {
      const sent = backupSent?.[index]
      return (
        sent?.path === backup.path &&
        sent.content === backup.content &&
        sent.baseVersion === backup.baseVersion
      )
    })

  const sendBackups = async (backups: BufferBackup[]): Promise<void> => {
    const workspaceId = liveId()
    const { system } = planeto
    if (!system || workspaceId === null) return
    backupSent = backups
    const result = await call(() => system.saveBackups(workspaceId, backups))
    // Tried again with the next change.
    if (!result.ok && backupSent === backups) backupSent = null
  }

  /** While a folder is being left, `leaving` decides what is kept. */
  const scheduleBackup = (state: WorkspaceStore): void => {
    if (!canSaveSession(state) || state.isSwitching || backupTimer !== undefined) return
    if (isSent(backupsOf(state))) return
    // Not put off by further typing: a crash loses at most this much.
    backupTimer = setTimeout(() => {
      backupTimer = undefined
      const current = get()
      if (canSaveSession(current) && !current.isSwitching) void sendBackups(backupsOf(current))
    }, BACKUP_DELAY)
  }

  /** The buffer left unsaved by a crash, over what is on disk now. */
  const recovered = (
    document: EditorDocument | null,
    backups: readonly BufferBackup[],
    path: WorkspacePath,
  ): EditorDocument | null => {
    const backup = backups.find((each) => each.path === path)
    if (!backup || document?.content === backup.content) return document
    const { content, baseVersion, eol, hasBom } = backup
    // Saving reports a conflict if the file has changed since the edits were made.
    if (document?.disk) {
      return { ...document, content, isDirty: true, disk: { ...document.disk, baseVersion } }
    }
    const name = nameOf(path)
    const languageId = languageForName(name)
    if (languageId === null) return null
    // The file is gone: the buffer is all that is left of it.
    return {
      path,
      name,
      languageId,
      content,
      isDirty: true,
      isReadOnly: false,
      source: 'live',
      disk: { baseVersion, diskVersion: null, eol, hasBom, hasMixedEol: false },
    }
  }

  const restoreProject = async (): Promise<void> => {
    const started = generation
    set({ status: 'loading', errorMessage: null })
    const result = await call(() => planeto.workspace.restore())
    if (started !== generation) return
    if (result.ok && result.value) {
      const { project, session } = result.value
      // Unsaved buffers come back either way; this setting is about the tabs.
      const restoreTabs = useSettingsStore.getState().settings.general.restoreSession
      await adopt({
        project,
        session: restoreTabs ? session : { ...session, openPaths: [], activePath: null },
      })
    } else {
      await loadDemo()
      if (!result.ok && started === generation) set({ notice: result.error.message })
    }
    await refreshRecent()
  }

  // --- Session -------------------------------------------------------------

  const canSaveSession = (state: WorkspaceStore): boolean =>
    state.project?.source === 'live' && state.status === 'ready' && !restoring

  const sendSession = async (): Promise<void> => {
    sessionTimer = undefined
    const state = get()
    const { project } = state
    if (!project || !canSaveSession(state)) return
    await call(() => planeto.workspace.saveSession(project.id, sessionOf(state)))
  }

  const scheduleSession = (state: WorkspaceStore): void => {
    if (!canSaveSession(state)) return
    const key = JSON.stringify([state.project?.id, sessionOf(state)])
    if (key === sessionKey) return
    sessionKey = key
    clearTimeout(sessionTimer)
    sessionTimer = setTimeout(() => void sendSession(), SESSION_DELAY)
  }

  const flushSession = async (): Promise<void> => {
    if (sessionTimer === undefined) return
    clearTimeout(sessionTimer)
    await sendSession()
  }

  // --- Disk ----------------------------------------------------------------

  /** Compares an open document with its file. Runs in the queue, after pending saves. */
  const syncDocument = (path: WorkspacePath): Promise<void> => {
    const started = generation
    return enqueue(async () => {
      const workspaceId = liveId()
      if (started !== generation || workspaceId === null || !documentAt(path)) return
      const result = await call(() => planeto.workspace.readFile(workspaceId, path))
      const document = documentAt(path)
      if (started !== generation || !document?.disk) return
      if (!result.ok) {
        if (result.error.code === 'NOT_FOUND') patchDisk(path, { diskVersion: null })
        else if (result.error.code !== 'STALE_WORKSPACE') {
          set({
            notice: tr('{0} could not be checked: {1}', document.name, result.error.message),
          })
        }
        return
      }
      const { version } = result.value
      if (version === document.disk.baseVersion) patchDisk(path, { diskVersion: version })
      else if (document.isDirty) patchDisk(path, { diskVersion: version })
      else replaceContent(path, result.value)
    })
  }

  const replaceContent = (path: WorkspacePath, file: TextFile): void => {
    const next = liveDocument(path, file)
    if (!next) return
    savedContent.set(path, next.content)
    patchDocument(path, {
      content: next.content,
      isDirty: false,
      isReadOnly: next.isReadOnly,
      disk: next.disk,
    })
  }

  const trackSave = (path: WorkspacePath, delta: 1 | -1): void => {
    const count = (pendingSaves.get(path) ?? 0) + delta
    if (count > 0) pendingSaves.set(path, count)
    else pendingSaves.delete(path)
    set({ savingPaths: [...pendingSaves.keys()] })
  }

  const markSaved = (path: WorkspacePath, sent: string, version: FileVersion): void => {
    const current = documentAt(path)
    if (!current?.disk) return
    savedContent.set(path, sent)
    patchDocument(path, {
      // Typing during the write leaves the document dirty.
      isDirty: current.content !== sent,
      disk: { ...current.disk, baseVersion: version, diskVersion: version, hasMixedEol: false },
    })
  }

  const write = (path: WorkspacePath, overwrite: boolean): Promise<OperationResult<SaveStatus>> => {
    const target = documentAt(path)
    if (!target) return Promise.resolve(notOpen())
    if (target.source !== 'live') return Promise.resolve(notInDemo())
    const started = generation
    trackSave(path, 1)

    return enqueue(async (): Promise<OperationResult<SaveStatus>> => {
      const workspaceId = liveId()
      if (started !== generation || workspaceId === null) return stale()
      const document = documentAt(path)
      if (!document?.disk) return notOpen()
      if (document.isReadOnly) {
        return failure('PERMISSION_DENIED', tr('{0} is read-only.', document.name))
      }
      const { baseVersion, diskVersion, eol, hasBom } = document.disk
      if (!overwrite && !document.isDirty && diskVersion === baseVersion) {
        return { ok: true, value: 'saved' }
      }
      const expectedVersion: FileVersion | null = overwrite ? diskVersion : baseVersion
      const sent = document.content
      const result = await call(() =>
        planeto.workspace.writeFile(workspaceId, {
          path,
          content: sent,
          eol,
          hasBom,
          expectedVersion,
        }),
      )
      if (started !== generation) return stale()
      if (!result.ok) return failed(result.error)
      const outcome = result.value
      if (outcome.status === 'conflict') {
        patchDisk(path, { diskVersion: outcome.diskVersion })
        return { ok: true, value: 'conflict' }
      }
      markSaved(path, sent, outcome.version)
      return { ok: true, value: 'saved' }
    }).finally(() => {
      if (started === generation) trackSave(path, -1)
    })
  }

  // --- Save As -------------------------------------------------------------

  /** Windows paths ignore case. */
  const tabAt = (path: WorkspacePath) => {
    const wanted = path.toLowerCase()
    return get().openDocuments.find((document) => document.path.toLowerCase() === wanted)
  }

  /** Shows the file that "Save As" has just written. */
  const openSaved = async (
    workspaceId: string,
    target: WorkspacePath,
  ): Promise<OperationResult> => {
    const started = generation
    const read = await call(() => planeto.workspace.readFile(workspaceId, target))
    if (started !== generation) return stale()
    const next = read.ok ? liveDocument(target, read.value) : null
    if (!read.ok || !next) {
      const reason = read.ok ? tr('it is not a text file.') : read.error.message
      return failure(
        'UNSUPPORTED_CONTENT',
        tr('Saved {0}, but it cannot be opened: {1}', nameOf(target), reason),
      )
    }
    const open = documentAt(target)
    // Edits typed into that tab meanwhile stay; it then reports the change on disk.
    if (open?.isDirty) patchDisk(target, { diskVersion: read.value.version })
    else if (open) replaceContent(target, read.value)
    else savedContent.set(target, next.content)
    set((state) =>
      activated(state, target, open ? state.openDocuments : [...state.openDocuments, next]),
    )
    void loadExpanded()
    return OPENED
  }

  const saveAs = async (path: WorkspacePath): Promise<OperationResult> => {
    const source = documentAt(path)
    if (!source) return notOpen()
    if (source.source !== 'live') return notInDemo()
    const workspaceId = liveId()
    if (workspaceId === null) return stale()
    const started = generation
    // Outside the queue: saving and disk checks go on while the dialog is open.
    const picked = await call(() => planeto.workspace.pickSavePath(workspaceId, path))
    if (started !== generation) return stale()
    if (!picked.ok) return failed(picked.error)

    const { existingVersion } = picked.value
    const isSame = picked.value.path.toLowerCase() === path.toLowerCase()
    const target = isSame ? path : (tabAt(picked.value.path)?.path ?? picked.value.path)
    trackSave(path, 1)

    return enqueue(async (): Promise<OperationResult> => {
      if (started !== generation) return stale()
      const document = documentAt(path)
      if (!document?.disk) return notOpen()
      if (isSame && document.isReadOnly) {
        return failure('PERMISSION_DENIED', tr('{0} is read-only.', document.name))
      }
      const name = nameOf(target)
      if (!isSame && documentAt(target)?.isDirty) {
        return failure(
          'ALREADY_EXISTS',
          tr('{0} is open with unsaved changes. Save or close it first.', name),
        )
      }
      const { eol, hasBom } = document.disk
      const sent = document.content
      const result = await call(() =>
        planeto.workspace.writeFile(workspaceId, {
          path: target,
          content: sent,
          eol,
          hasBom,
          expectedVersion: existingVersion,
        }),
      )
      if (started !== generation) return stale()
      if (!result.ok) return failed(result.error)
      const outcome = result.value
      if (outcome.status === 'conflict') {
        patchDisk(target, { diskVersion: outcome.diskVersion })
        return failure(
          'ALREADY_EXISTS',
          tr('{0} changed on disk and was not overwritten. Try Save As again.', name),
        )
      }
      if (isSame) {
        markSaved(path, sent, outcome.version)
        return OPENED
      }
      const folder = parentOf(target)
      const node = folder === '' ? null : findNode(get().tree, folder)
      if (folder === '' || (node?.kind === 'directory' && node.loadState !== 'unloaded')) {
        void loadDirectory(folder, true)
      }
      return openSaved(workspaceId, target)
    }).finally(() => {
      if (started === generation) trackSave(path, -1)
    })
  }

  // --- Folders -------------------------------------------------------------

  const showUnsaved = (unsaved: readonly WorkspacePath[]): void => {
    const first = unsaved[0]
    if (first !== undefined) get().setActiveDocument(first)
    const count = Math.max(1, unsaved.length)
    set({
      notice: count === 1 ? tr('1 file was not saved.') : tr('{0} files were not saved.', count),
    })
  }

  const confirmDiscard = async (): Promise<OperationResult> => {
    const dirty = get().openDocuments.filter((document) => document.isDirty).length
    if (dirty === 0) return OPENED
    const answer = await call(() => planeto.workspace.confirmUnsaved(dirty))
    if (!answer.ok) return failed(answer.error)
    if (answer.value === 'discard') return OPENED
    if (answer.value === 'save') {
      const { unsaved } = await get().saveAll()
      if (unsaved.length === 0 && !get().openDocuments.some((document) => document.isDirty)) {
        return OPENED
      }
      showUnsaved(unsaved)
    }
    return failure('CANCELLED', tr('The folder was not changed.'))
  }

  /** Shared by every action that leaves the current project. */
  const leaving = async (action: () => Promise<OperationResult>): Promise<OperationResult> => {
    if (get().isSwitching) return failure('CANCELLED', tr('Another folder is being opened.'))
    // Raised before the unsaved check, so that nothing can be typed after it.
    set({ isSwitching: true })
    // Recovered edits that are not on screen yet were not asked about, so their backup stays.
    const halfRestored = restoring
    try {
      const confirmed = await confirmDiscard()
      if (!confirmed.ok) return confirmed
      // Saved or given up on by choice.
      clearTimeout(backupTimer)
      backupTimer = undefined
      if (!halfRestored) await sendBackups([])
      backupSent = null
      await flushSession()
      return await action()
    } finally {
      set({ isSwitching: false })
    }
  }

  const open = (
    request: () => Promise<OperationResult<OpenedWorkspace>>,
  ): Promise<OperationResult> => {
    // The browser has no folders, so there is nothing to ask about.
    if (!isDesktop) return call(request).then((r) => (r.ok ? OPENED : failed(r.error)))
    return leaving(async () => {
      const result = await call(request)
      const outcome = result.ok ? await adopt(result.value) : failed<undefined>(result.error)
      await refreshRecent()
      return outcome
    })
  }

  // --- File operations -----------------------------------------------------

  const create = async (
    kind: 'file' | 'directory',
    parentPath: WorkspacePath,
    name: string,
  ): Promise<OperationResult<WorkspacePath>> => {
    const workspaceId = liveId()
    if (workspaceId === null) return notInDemo()
    const problem = entryNameProblem(name)
    if (problem !== null) return failure('INVALID_ARGUMENT', tr(problem))
    const path = joinPath(parentPath, name)
    const started = generation
    const result = await call(() =>
      kind === 'file'
        ? planeto.workspace.createFile(workspaceId, path)
        : planeto.workspace.createDirectory(workspaceId, path),
    )
    if (started !== generation) return stale()
    if (!result.ok) return failed(result.error)
    set((state) => ({
      expandedPaths:
        parentPath === '' || state.expandedPaths.includes(parentPath)
          ? state.expandedPaths
          : [...state.expandedPaths, parentPath],
    }))
    await loadDirectory(parentPath, true)
    if (started !== generation) return stale()
    set({ selectedPath: path })
    return { ok: true, value: path }
  }

  /**
   * A tab can outlive its file. Renaming onto its path would leave two documents with one path and
   * lose its buffer. Case is ignored, as Windows does.
   */
  const isHeldByTab = (from: WorkspacePath, to: WorkspacePath): boolean => {
    const destination = to.toLowerCase()
    return get().openDocuments.some(
      (document) =>
        !isWithin(document.path, from) && isWithin(document.path.toLowerCase(), destination),
    )
  }

  const applyRename = (from: WorkspacePath, to: WorkspacePath): void => {
    const move = (path: WorkspacePath) => movePath(path, from, to)
    for (const [path, content] of [...savedContent]) {
      if (!isWithin(path, from)) continue
      savedContent.delete(path)
      savedContent.set(move(path), content)
    }
    set((state) => ({
      tree: renameNodes(state.tree, from, to),
      expandedPaths: state.expandedPaths.map(move),
      selectedPath: state.selectedPath === null ? null : move(state.selectedPath),
      activeDocumentPath: state.activeDocumentPath === null ? null : move(state.activeDocumentPath),
      revealRequest: state.revealRequest && {
        ...state.revealRequest,
        path: move(state.revealRequest.path),
      },
      openDocuments: state.openDocuments.map((document) => {
        if (!isWithin(document.path, from)) return document
        const path = move(document.path)
        const name = nameOf(path)
        return { ...document, path, name, languageId: languageForName(name) ?? 'plaintext' }
      }),
    }))
  }

  const applyTrash = (path: WorkspacePath): void => {
    for (const document of get().openDocuments) {
      if (!isWithin(document.path, path)) continue
      if (document.isDirty) patchDisk(document.path, { diskVersion: null })
      else {
        savedContent.delete(document.path)
        set((state) => closed(state, document.path))
      }
    }
    set((state) => ({
      tree: removeNode(state.tree, path),
      expandedPaths: state.expandedPaths.filter((expanded) => !isWithin(expanded, path)),
      selectedPath:
        state.selectedPath !== null && isWithin(state.selectedPath, path)
          ? null
          : state.selectedPath,
    }))
  }

  // --- Connection with main --------------------------------------------------

  /** A change reported by main's watcher. */
  const handleChange = (change: WorkspaceChange): void => {
    if (change.workspaceId !== liveId()) return
    if (change.type === 'unavailable') {
      set({ notice: tr('The folder is no longer available. Open files are kept in memory.') })
      return
    }
    if (change.type === 'overflow') {
      void get().refresh()
      return
    }
    // Only folders that have been read are read again.
    const folders = new Set(change.paths.map(parentOf))
    for (const folder of folders) {
      const node = folder === '' ? null : findNode(get().tree, folder)
      if (folder === '' || (node?.kind === 'directory' && node.loadState !== 'unloaded')) {
        void loadDirectory(folder, true)
      }
    }
    for (const { path } of get().openDocuments) {
      if (change.paths.some((changed) => isWithin(path, changed))) void syncDocument(path)
    }
  }

  if (isDesktop) {
    let sentCount = 0
    const sendCount = async (): Promise<void> => {
      const count = Math.min(selectUnsavedCount(get()), WORKSPACE_LIMITS.unsavedCount)
      if (count === sentCount) return
      sentCount = count
      await call(() => planeto.window.setUnsavedCount(count))
    }
    // Another launch named a folder: opened like any other, unsaved files are asked about first.
    const { system } = planeto
    // One that arrives during a switch waits for it to end instead of being turned away.
    let isOpenWaiting = false
    const openRequested = (): void => {
      if (!system) return
      isOpenWaiting = get().isSwitching
      if (!isOpenWaiting) void open(() => system.openRequested())
    }
    system?.onOpenRequest(openRequested)
    store.subscribe((state) => {
      void sendCount()
      scheduleSession(state)
      scheduleBackup(state)
      if (isOpenWaiting && !state.isSwitching) openRequested()
    })
    planeto.workspace.onChange(handleChange)
    planeto.window.onSaveAllRequested((requestId) => {
      void (async () => {
        const { unsaved } = await get().saveAll()
        if (unsaved.length > 0) showUnsaved(unsaved)
        // The count has to reach main before the answer does.
        await sendCount()
        await call(() => planeto.window.finishClose(requestId, unsaved.length === 0))
      })()
    })
  }

  return {
    project: null,
    tree: [],
    expandedPaths: [],
    selectedPath: null,
    openDocuments: [],
    activeDocumentPath: null,
    cursor: null,
    status: 'idle',
    errorMessage: null,
    revealRequest: null,
    notice: null,
    recentFolders: [],
    savingPaths: [],
    isRootTruncated: false,
    isSwitching: false,

    load: () => {
      loading ??= isDesktop ? restoreProject() : loadDemo()
      return loading
    },

    toggleExpanded: (path) => {
      const expand = !get().expandedPaths.includes(path)
      set(({ expandedPaths }) => ({
        expandedPaths: expand
          ? [...expandedPaths, path]
          : expandedPaths.filter((entry) => entry !== path),
      }))
      if (!expand || liveId() === null) return
      const node = findNode(get().tree, path)
      if (node?.kind !== 'directory') return
      if (node.loadState === 'unloaded' || node.loadState === 'error') void loadDirectory(path)
    },

    select: (selectedPath) => set({ selectedPath }),

    openDocument: async (path) => {
      const isOpen = () => documentAt(path) !== undefined
      const activate = () => {
        set((state) => activated(state, path))
        void loadExpanded()
        return OPENED
      }
      if (isOpen()) return activate()
      const started = generation
      const workspaceId = liveId()

      if (workspaceId === null) {
        const result = await workspaceService.readDocument(path)
        if (started !== generation) return stale()
        if (!result.ok) return result
        // Another call may have opened it while this one was reading.
        if (!isOpen()) {
          savedContent.set(path, result.value.content)
          set((state) => activated(state, path, [...state.openDocuments, result.value]))
          return OPENED
        }
        return activate()
      }

      const node = findNode(get().tree, path)
      if (node?.kind === 'file' && node.languageId === null) return notText(node.name)
      if (languageForName(nameOf(path)) === null) return notText(nameOf(path))
      const result = await call(() => planeto.workspace.readFile(workspaceId, path))
      if (started !== generation) return stale()
      if (!result.ok) return failed(result.error)
      if (!isOpen()) {
        const document = liveDocument(path, result.value)
        if (!document) return notText(nameOf(path))
        savedContent.set(path, document.content)
        set((state) => activated(state, path, [...state.openDocuments, document]))
        void loadExpanded()
        return OPENED
      }
      return activate()
    },

    closeDocument: (path) => {
      savedContent.delete(path)
      set((state) => closed(state, path))
    },

    setActiveDocument: (path) => {
      if (!documentAt(path)) return
      set((state) => activated(state, path))
      void loadExpanded()
    },

    updateContent: (path, content) => {
      const target = documentAt(path)
      if (!target || target.isReadOnly || target.content === content) return
      const isDirty = content !== savedContent.get(path)
      patchDocument(path, { content, isDirty })
      // Undone back to the saved text while the file moved on: show what is on disk now.
      const { disk } = target
      if (!isDirty && disk && disk.diskVersion !== null && disk.diskVersion !== disk.baseVersion) {
        void syncDocument(path)
      }
    },

    setCursor: (cursor) => set({ cursor }),

    revealRange: async (path, range) => {
      const result = await get().openDocument(path)
      if (result.ok) {
        lastRequestId += 1
        set({ revealRequest: { path, range, requestId: lastRequestId } })
      }
      return result
    },

    clearReveal: (requestId) =>
      set((state) =>
        state.revealRequest?.requestId === requestId ? { revealRequest: null } : state,
      ),

    dismissNotice: () => set({ notice: null }),

    openFolder: () => open(() => planeto.workspace.openFolder()),

    openRecent: (recentId) => open(() => planeto.workspace.openRecent(recentId)),

    createProject: (name, content) => open(() => planeto.workspace.createProject(name, content)),

    openFile: async () => {
      const workspaceId = liveId()
      if (workspaceId === null)
        return failure('NOT_AVAILABLE', tr('Open a folder to choose a file.'))
      const started = generation
      const picked = await call(() => planeto.workspace.pickFile(workspaceId))
      if (started !== generation) return stale()
      if (!picked.ok) return failed(picked.error)
      return get().openDocument(tabAt(picked.value)?.path ?? picked.value)
    },

    closeFolder: () => {
      if (liveId() === null) return Promise.resolve(OPENED)
      return leaving(async () => {
        const workspaceId = liveId()
        if (workspaceId === null) return OPENED
        const result = await call(() => planeto.workspace.closeFolder(workspaceId))
        if (!result.ok && result.error.code !== 'STALE_WORKSPACE') return result
        reset({})
        restoring = false
        loading = loadDemo()
        await loading
        await refreshRecent()
        return OPENED
      })
    },

    saveDocument: (path) => write(path, false),

    overwriteDocument: (path) => write(path, true),

    reloadDocument: (path) => {
      const target = documentAt(path)
      if (!target) return Promise.resolve(notOpen())
      if (target.source !== 'live') return Promise.resolve(notInDemo())
      const started = generation
      return enqueue(async (): Promise<OperationResult> => {
        const workspaceId = liveId()
        if (started !== generation || workspaceId === null) return stale()
        const result = await call(() => planeto.workspace.readFile(workspaceId, path))
        if (started !== generation) return stale()
        if (!result.ok) {
          if (result.error.code === 'NOT_FOUND') patchDisk(path, { diskVersion: null })
          return failed(result.error)
        }
        if (!documentAt(path)) return notOpen()
        replaceContent(path, result.value)
        return OPENED
      })
    },

    saveDocumentAs: async (path) => {
      const started = generation
      // A caller tells success from failure by `notice`, so an older one must not remain.
      set({ notice: null })
      const result = await saveAs(path)
      if (result.ok || started !== generation) return
      const { code, message } = result.error
      if (code !== 'CANCELLED' && code !== 'STALE_WORKSPACE') set({ notice: message })
    },

    saveAll: async () => {
      const paths = get()
        .openDocuments.filter((document) => document.isDirty)
        .map((document) => document.path)
      const unsaved: WorkspacePath[] = []
      for (const path of paths) {
        const result = await get().saveDocument(path)
        const document = documentAt(path)
        if (!document) continue
        if (!result.ok || result.value === 'conflict' || document.isDirty) unsaved.push(path)
      }
      return { unsaved }
    },

    createFile: (parentPath, name) => create('file', parentPath, name),

    createDirectory: (parentPath, name) => create('directory', parentPath, name),

    renameEntry: (path, newName) => {
      if (liveId() === null) return Promise.resolve(notInDemo())
      const problem = entryNameProblem(newName)
      if (problem !== null) return Promise.resolve(failure('INVALID_ARGUMENT', tr(problem)))
      if (newName === nameOf(path)) return Promise.resolve({ ok: true, value: path })
      const started = generation
      return enqueue(async (): Promise<OperationResult<WorkspacePath>> => {
        const workspaceId = liveId()
        if (started !== generation || workspaceId === null) return stale()
        if (isHeldByTab(path, joinPath(parentOf(path), newName))) {
          return failure(
            'ALREADY_EXISTS',
            tr('An open tab still uses the name {0}. Close it first.', newName),
          )
        }
        const result = await call(() => planeto.workspace.renameEntry(workspaceId, path, newName))
        if (started !== generation) return stale()
        if (!result.ok) return result
        applyRename(path, result.value)
        void loadDirectory(parentOf(path), true)
        return result
      })
    },

    trashEntry: (path) => {
      if (liveId() === null) return Promise.resolve(notInDemo())
      const started = generation
      return enqueue(async (): Promise<OperationResult> => {
        const workspaceId = liveId()
        if (started !== generation || workspaceId === null) return stale()
        const result = await call(() => planeto.workspace.trashEntry(workspaceId, path))
        if (started !== generation) return stale()
        if (!result.ok) return result
        applyTrash(path)
        void loadDirectory(parentOf(path), true)
        return result
      })
    },

    refresh: async () => {
      if (liveId() === null) return
      const started = generation
      const folders = directoriesOf(get().tree)
        .filter((node) => node.loadState !== 'unloaded')
        .map((node) => node.path)
      const [root] = await Promise.all(['', ...folders].map((path) => loadDirectory(path, true)))
      if (started !== generation) return
      if (root && !root.ok) set({ notice: root.error.message })
      await Promise.all(get().openDocuments.map((document) => syncDocument(document.path)))
    },
  }
})

/** Dirty live documents; demo edits are never saved and do not count. */
export const selectUnsavedCount = (state: WorkspaceStore): number =>
  state.openDocuments.filter((document) => document.isDirty && document.source === 'live').length

// Loaded on first import so that every consumer sees the project without coordinating.
void useWorkspaceStore.getState().load()
