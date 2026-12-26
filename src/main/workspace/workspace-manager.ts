/**
 * The open folder: native dialogs, the active root, its watcher and the Recycle Bin. `dialog` and
 * `shell` are used through their modules at call time, so that end-to-end tests can replace them.
 */
import { randomUUID } from 'node:crypto'
import { mkdir, stat, writeFile } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import {
  dialog,
  shell,
  type BrowserWindow,
  type MessageBoxOptions,
  type OpenDialogOptions,
  type OpenDialogReturnValue,
  type SaveDialogOptions,
  type SaveDialogReturnValue,
} from 'electron'
import type {
  DirectoryListing,
  OpenedWorkspace,
  OperationResult,
  PickedSavePath,
  RecentFolder,
  TextFile,
  WorkspaceChange,
  WorkspacePath,
  WorkspaceSession,
  WriteFileOutcome,
  WriteFileRequest,
} from '@shared/types'
import type { ProjectContent } from '@shared/mobile'
import { entryNameProblem } from '@shared/workspace-protocol'
import { isPolishUi } from '../core/language'
import { failure, success } from '../core/ipc-guard'
import { createSerialQueue } from '../core/serial-queue'
import type { ToolWorkspace } from '../core/tool-domain'
import { createProjectFolder, workspacePathOf } from './dialog-paths'
import * as files from './file-service'
import { mobileTemplate } from './mobile-template'
import { swiftuiTemplate } from './swiftui-template'
import { fsFailure } from './fs-errors'
import {
  isInsideOrEqual,
  isSamePath,
  realPathOrResolved,
  resolveExisting,
  type GuardContext,
} from './path-guard'
import { EMPTY_SESSION } from './session'
import { createStateFile, type FolderRecord } from './state-file'
import { watchWorkspace } from './watcher'
import { localize } from '../core/localize'

export const STATE_FILE_NAME = 'workspace-state.json'

export interface WorkspaceManagerOptions {
  readonly getWindow: () => BrowserWindow | null
  readonly userDataDirectory: string
  /** Where new projects go until the user chooses another folder. */
  readonly documentsDirectory: () => string
  readonly emitChange: (change: WorkspaceChange) => void
  /** A folder became usable by the developer tools. */
  readonly onOpened?: (workspace: ToolWorkspace) => void
  /** It stopped being usable; called before another folder is opened. */
  readonly onClosed?: (workspaceId: string) => void
}

interface ActiveWorkspace {
  /** `ProjectInfo.id`: new on every open. */
  readonly id: string
  readonly folderId: string
  readonly context: GuardContext
  /** The developer tools' view; its `mutate` queue is the one of all file mutations. */
  readonly tool: ToolWorkspace
  readonly stopWatching: () => void
  session: WorkspaceSession
}

const stale = () => failure('STALE_WORKSPACE', 'The folder is no longer open.')
const busy = () => failure('NOT_AVAILABLE', 'Another dialog is already open.')
const unavailable = () => failure('NOT_FOUND', 'The folder is no longer available.')

function folderName(path: string): string {
  // A drive root has no base name.
  return basename(path) || path.replace(/[\\/:]+$/, '')
}

export function createWorkspaceManager(options: WorkspaceManagerOptions) {
  const { getWindow, userDataDirectory, emitChange, onOpened, onClosed } = options
  const state = createStateFile(join(userDataDirectory, STATE_FILE_NAME))
  /** Opening and closing never interleave. */
  const lifecycle = createSerialQueue()
  let active: ActiveWorkspace | null = null
  let dialogOpen = false
  /** Chosen for new projects with the native dialog; the renderer never names a location. */
  let projectParent: string | null = null
  /** A folder named on the command line, until the renderer has opened it. */
  let requested: string | null = null
  /** The renderer is gone: the folder stays open, but the developer tools have closed it. */
  let suspended = false

  const deactivate = (): void => {
    const previous = active
    const wasSuspended = suspended
    active?.stopWatching()
    active = null
    suspended = false
    if (previous !== null && !wasSuspended) onClosed?.(previous.id)
  }

  const opened = (workspace: ActiveWorkspace): OpenedWorkspace => ({
    project: { id: workspace.id, name: folderName(workspace.context.root), source: 'live' },
    session: workspace.session,
  })

  /**
   * Makes `path` the open folder. `isStored` marks a path from the state file, which must still be
   * the real folder and not, for example, a junction that has replaced it.
   */
  const activate = async (
    path: string,
    isStored: boolean,
  ): Promise<OperationResult<OpenedWorkspace>> => {
    const context: GuardContext = {
      root: await realPathOrResolved(path),
      protectedDirectory: await realPathOrResolved(userDataDirectory),
    }
    const isDirectory = await stat(context.root).then(
      (stats) => stats.isDirectory(),
      () => false,
    )
    if (!isDirectory || (isStored && !isSamePath(context.root, path))) return unavailable()
    if (isInsideOrEqual(context.root, context.protectedDirectory)) {
      return failure('PERMISSION_DENIED', 'This folder is used by PlanetoIDE and cannot be opened.')
    }

    let record: FolderRecord
    try {
      record = await state.remember(context.root)
    } catch (error) {
      // Not remembering the folder is no reason not to open it.
      console.error('The workspace state could not be saved', error)
      record = {
        id: randomUUID(),
        path: context.root,
        lastOpenedAt: Date.now(),
        session: EMPTY_SESSION,
      }
    }

    deactivate()
    const id = randomUUID()
    const tool: ToolWorkspace = {
      id,
      root: context.root,
      guard: context,
      mutate: createSerialQueue(),
    }
    active = {
      id,
      folderId: record.id,
      context,
      tool,
      stopWatching: watchWorkspace(context.root, id, emitChange),
      session: record.session,
    }
    onOpened?.(tool)
    return success(opened(active))
  }

  /** Runs `operation` on the open folder, if `workspaceId` still names it. */
  const withWorkspace = async <T>(
    workspaceId: string,
    operation: (workspace: ActiveWorkspace) => Promise<OperationResult<T>>,
  ): Promise<OperationResult<T>> => {
    const workspace = active
    if (workspace === null || workspace.id !== workspaceId) return stale()
    try {
      return await operation(workspace)
    } catch (error) {
      return fsFailure(error)
    }
  }

  const mutation = <T>(
    workspaceId: string,
    operation: (context: GuardContext) => Promise<OperationResult<T>>,
  ): Promise<OperationResult<T>> =>
    withWorkspace(workspaceId, (workspace) =>
      workspace.tool.mutate(() => operation(workspace.context)),
    )

  const withDialog = async <T>(
    operation: () => Promise<OperationResult<T>>,
  ): Promise<OperationResult<T>> => {
    if (dialogOpen) return busy()
    dialogOpen = true
    try {
      return await operation()
    } finally {
      dialogOpen = false
    }
  }

  const showOpen = (dialogOptions: OpenDialogOptions): Promise<OpenDialogReturnValue> => {
    const window = getWindow()
    return window === null
      ? dialog.showOpenDialog(dialogOptions)
      : dialog.showOpenDialog(window, dialogOptions)
  }

  const showSave = (dialogOptions: SaveDialogOptions): Promise<SaveDialogReturnValue> => {
    const window = getWindow()
    return window === null
      ? dialog.showSaveDialog(dialogOptions)
      : dialog.showSaveDialog(window, dialogOptions)
  }

  /** For operations that start by reading the state file, which may be locked for a moment. */
  const reportingFailure = async <T>(
    operation: () => Promise<OperationResult<T>>,
  ): Promise<OperationResult<T>> => {
    try {
      return await operation()
    } catch (error) {
      return fsFailure(error)
    }
  }

  /** No fallback: anything that cannot go to the Recycle Bin stays where it is. */
  const moveToTrash = async (
    context: GuardContext,
    path: WorkspacePath,
  ): Promise<OperationResult> => {
    const checked = await files.resolveForTrash(context, path)
    if (!checked.ok) return checked
    try {
      await shell.trashItem(checked.value)
    } catch {
      return failure('IO_ERROR', 'The item could not be moved to the Recycle Bin.')
    }
    return success()
  }

  const projectParentDirectory = async (): Promise<string> =>
    projectParent ?? (await realPathOrResolved(options.documentsDirectory()))

  return {
    hasOpenFolder: (): boolean => active !== null,

    /** Stable across restarts; `null` when `workspaceId` no longer names the open folder. */
    folderId: (workspaceId?: string): string | null =>
      active !== null && (workspaceId === undefined || active.id === workspaceId)
        ? active.folderId
        : null,

    getToolWorkspace: (workspaceId: string): ToolWorkspace | null =>
      !suspended && active?.id === workspaceId ? active.tool : null,

    /** The renderer's document is gone (reload, crash). `restore` opens the tools again. */
    suspend: (): void => {
      if (active === null || suspended) return
      suspended = true
      onClosed?.(active.id)
    },

    /** A native question of a developer tool; `null` while another dialog is open. */
    confirm: async (question: MessageBoxOptions): Promise<number | null> => {
      if (dialogOpen) return null
      dialogOpen = true
      try {
        const window = getWindow()
        const { response } = await (window === null
          ? dialog.showMessageBox(question)
          : dialog.showMessageBox(window, question))
        return response
      } finally {
        dialogOpen = false
      }
    },

    /** Recycle Bin for a developer tool: no question and no queueing (see `ToolContext.trash`). */
    trash: async (workspace: ToolWorkspace, path: WorkspacePath): Promise<OperationResult> => {
      if (active?.tool !== workspace) return stale()
      try {
        return await moveToTrash(workspace.guard, path)
      } catch (error) {
        return fsFailure(error)
      }
    },

    openFolder: (): Promise<OperationResult<OpenedWorkspace>> =>
      withDialog(async () => {
        const { canceled, filePaths } = await showOpen({ properties: ['openDirectory'] })
        const [path] = filePaths
        if (canceled || path === undefined) return failure('CANCELLED', 'No folder was chosen.')
        return lifecycle(() => activate(path, false))
      }),

    projectLocation: (choose: boolean): Promise<OperationResult<string>> =>
      reportingFailure(async () => {
        const current = await projectParentDirectory()
        if (!choose) return success(current)
        return withDialog<string>(async () => {
          const { canceled, filePaths } = await showOpen({
            title: localize('Choose where to create the project'),
            defaultPath: current,
            properties: ['openDirectory', 'createDirectory', 'dontAddToRecent'],
          })
          const [chosen] = filePaths
          if (canceled || chosen === undefined) {
            return failure('CANCELLED', 'No folder was chosen.')
          }
          projectParent = chosen
          return success(chosen)
        })
      }),

    /** A new folder in the project location, with the files of an app when asked, opened. */
    createProject: (
      name: string,
      content: ProjectContent,
    ): Promise<OperationResult<OpenedWorkspace>> =>
      lifecycle(() =>
        reportingFailure(async () => {
          // Before joining: a separator would put the project somewhere else.
          const problem = entryNameProblem(name)
          if (problem !== null) return failure('INVALID_ARGUMENT', problem)
          const chosen = join(await projectParentDirectory(), name)
          const folder = await createProjectFolder(chosen, userDataDirectory)
          if (!folder.ok) return folder
          if (content.length > 0) {
            const template =
              content === 'swiftui'
                ? swiftuiTemplate(name, isPolishUi())
                : mobileTemplate(name, content, isPolishUi())
            for (const [file, text] of Object.entries(template)) {
              const target = join(folder.value, ...file.split('/'))
              await mkdir(dirname(target), { recursive: true })
              // The folder was just created; `wx` still never replaces a file.
              await writeFile(target, text, { flag: 'wx' })
            }
          }
          return activate(folder.value, true)
        }),
      ),

    pickFile: (workspaceId: string): Promise<OperationResult<WorkspacePath>> =>
      withWorkspace(workspaceId, (workspace) =>
        withDialog<WorkspacePath>(async () => {
          const { context } = workspace
          const { canceled, filePaths } = await showOpen({
            defaultPath: context.root,
            properties: ['openFile', 'dontAddToRecent'],
          })
          const [chosen] = filePaths
          if (canceled || chosen === undefined) return failure('CANCELLED', 'No file was chosen.')
          if (active !== workspace) return stale()
          const path = workspacePathOf(context, chosen)
          if (!path.ok) return path
          const target = await resolveExisting(context, path.value)
          if (!target.ok) return target
          if (!(await stat(target.value)).isFile()) {
            return failure('UNSUPPORTED_CONTENT', 'This is not a regular file.')
          }
          return success(path.value)
        }),
      ),

    /** Asks only; writing goes through `writeFile` with the version reported here. */
    pickSavePath: (
      workspaceId: string,
      suggestedPath: WorkspacePath,
    ): Promise<OperationResult<PickedSavePath>> =>
      withWorkspace(workspaceId, (workspace) =>
        withDialog<PickedSavePath>(async () => {
          const { context } = workspace
          const { canceled, filePath } = await showSave({
            defaultPath: join(context.root, ...suggestedPath.split('/')),
            properties: ['showOverwriteConfirmation', 'dontAddToRecent'],
          })
          if (canceled || filePath === '') return failure('CANCELLED', 'No file was chosen.')
          if (active !== workspace) return stale()
          const path = workspacePathOf(context, filePath)
          return path.ok ? files.inspectSaveTarget(context, path.value) : path
        }),
      ),

    openRecent: (recentId: string): Promise<OperationResult<OpenedWorkspace>> =>
      lifecycle(() =>
        reportingFailure(async () => {
          const record = (await state.read()).folders.find((folder) => folder.id === recentId)
          return record === undefined ? unavailable() : activate(record.path, true)
        }),
      ),

    /** Remembers a folder for `restore` at start-up, or for `openRequested` later. */
    requestOpen: (path: string): void => {
      requested = path
    },

    openRequested: (): Promise<OperationResult<OpenedWorkspace>> =>
      lifecycle(() =>
        reportingFailure(async () => {
          const path = requested
          requested = null
          return path === null ? unavailable() : activate(path, false)
        }),
      ),

    restore: (): Promise<OperationResult<OpenedWorkspace | null>> =>
      lifecycle(() =>
        reportingFailure<OpenedWorkspace | null>(async () => {
          if (requested !== null) {
            const path = requested
            requested = null
            const result = await activate(path, false)
            if (result.ok) return result
          }
          // A reload of the renderer gets the folder that is already open.
          if (active !== null) {
            if (suspended) {
              suspended = false
              onOpened?.(active.tool)
            }
            return success(opened(active))
          }
          const { lastFolderId, folders } = await state.read()
          const record = folders.find((folder) => folder.id === lastFolderId)
          if (record === undefined) return success(null)
          const result = await activate(record.path, true)
          if (!result.ok) await state.clearLastFolder()
          return result
        }),
      ),

    closeFolder: (workspaceId: string): Promise<OperationResult> =>
      lifecycle(async () => {
        if (active?.id !== workspaceId) return stale()
        deactivate()
        try {
          await state.clearLastFolder()
        } catch (error) {
          return fsFailure(error)
        }
        return success()
      }),

    getRecentFolders: (): Promise<OperationResult<readonly RecentFolder[]>> =>
      reportingFailure(async () => {
        const { folders } = await state.read()
        return success(
          folders.map(({ id, path }) => ({
            id,
            name: folderName(path),
            parentName: dirname(path) === path ? '' : folderName(dirname(path)),
          })),
        )
      }),

    saveSession: (workspaceId: string, session: WorkspaceSession): Promise<OperationResult> =>
      withWorkspace(workspaceId, async (workspace) => {
        workspace.session = session
        await state.saveSession(workspace.folderId, session)
        return success()
      }),

    listDirectory: (
      workspaceId: string,
      path: WorkspacePath,
    ): Promise<OperationResult<DirectoryListing>> =>
      withWorkspace(workspaceId, ({ context }) => files.listDirectory(context, path)),

    readFile: (workspaceId: string, path: WorkspacePath): Promise<OperationResult<TextFile>> =>
      withWorkspace(workspaceId, ({ context }) => files.readTextFile(context, path)),

    writeFile: (
      workspaceId: string,
      request: WriteFileRequest,
    ): Promise<OperationResult<WriteFileOutcome>> =>
      mutation(workspaceId, (context) => files.writeTextFile(context, request)),

    createFile: (workspaceId: string, path: WorkspacePath): Promise<OperationResult> =>
      mutation(workspaceId, (context) => files.createFile(context, path)),

    createDirectory: (workspaceId: string, path: WorkspacePath): Promise<OperationResult> =>
      mutation(workspaceId, (context) => files.createDirectory(context, path)),

    renameEntry: (
      workspaceId: string,
      path: WorkspacePath,
      newName: string,
    ): Promise<OperationResult<WorkspacePath>> =>
      mutation(workspaceId, (context) => files.renameEntry(context, path, newName)),

    trashEntry: (workspaceId: string, path: WorkspacePath): Promise<OperationResult> =>
      withWorkspace(workspaceId, (workspace) =>
        withDialog(async () => {
          const target = await files.resolveForTrash(workspace.context, path)
          if (!target.ok) return target

          const window = getWindow()
          const question = {
            type: 'warning' as const,
            title: 'PlanetoIDE',
            message: localize(`Move "${basename(target.value)}" to the Recycle Bin?`),
            // Which of several equally named entries: relative, never an absolute path.
            detail: path,
            buttons: [localize('Move to Recycle Bin'), localize('Cancel')],
            defaultId: 1,
            cancelId: 1,
            noLink: true,
          }
          const { response } = await (window === null
            ? dialog.showMessageBox(question)
            : dialog.showMessageBox(window, question))
          if (response !== 0) return failure('CANCELLED', 'Nothing was deleted.')
          if (active !== workspace) return stale()

          // Checked again: the disk may have changed while the question was on screen.
          return workspace.tool.mutate(() => moveToTrash(workspace.context, path))
        }),
      ),

    /** The window is gone: stop watching. The folder is restored by the next window. */
    dispose: deactivate,
  }
}

export type WorkspaceManager = ReturnType<typeof createWorkspaceManager>
