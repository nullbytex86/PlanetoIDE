/** Registers a handler for every allowlisted channel, and for nothing else. */
import { app, ipcMain, type BrowserWindow, type IpcMainInvokeEvent } from 'electron'
import { IPC_INVOKE, IPC_INVOKE_ALLOWLIST } from '@shared/ipc-channels'
import type { AppInfo, OperationResult } from '@shared/types'
import { runClipboardCommand, type InputGate } from './core/clipboard'
import {
  failure,
  guardedInvoke,
  isTrustedSender,
  success,
  type IpcHandlers,
} from './core/ipc-guard'
import { setUiLanguage } from './core/language'
import type { CloseGuard } from './core/close-guard'
import { guardedToolInvoke, type ToolDomain } from './core/tool-domain'
import type { Preview } from './preview'
import type { WorkspaceManager } from './workspace/workspace-manager'

export interface IpcContext {
  readonly getWindow: () => BrowserWindow | null
  readonly rendererOrigin: string
  readonly preview: Preview
  readonly workspace: WorkspaceManager
  readonly closeGuard: CloseGuard
  /** Recent activations by the user, for the clipboard commands. */
  readonly userInput: InputGate
}

function appInfo(): AppInfo {
  return {
    name: app.getName(),
    version: app.getVersion(),
    platform: process.platform,
    isPackaged: app.isPackaged,
    versions: {
      electron: process.versions.electron,
      chrome: process.versions.chrome,
      node: process.versions.node,
    },
  }
}

/** Pause after an external open, so a misbehaving renderer cannot flood the desktop. */
const EXTERNAL_OPEN_COOLDOWN_MS = 1000

/** Runs one `operation` at a time and refuses new ones until the cooldown has passed. */
function rateLimited<A extends unknown[]>(
  operation: (...args: A) => Promise<OperationResult>,
  cooldownMs: number,
): (...args: A) => Promise<OperationResult> {
  let busy = false
  let readyAt = 0
  return async (...args) => {
    if (busy || performance.now() < readyAt) {
      return failure('NOT_AVAILABLE', 'Please wait a moment and try again.')
    }
    busy = true
    try {
      return await operation(...args)
    } finally {
      busy = false
      readyAt = performance.now() + cooldownMs
    }
  }
}

/** Registers the allowlisted channels of one developer tool, behind the same sender check. */
export type RegisterToolDomain = <M>(domain: ToolDomain<M>) => void

/** Registers the core channels and returns the registration of the tool domains. */
export function registerIpc(context: IpcContext): RegisterToolDomain {
  const { getWindow, rendererOrigin, preview, workspace, closeGuard, userInput } = context
  const onWindow = (action: (window: BrowserWindow) => void): OperationResult => {
    const window = getWindow()
    if (window === null) return failure('NOT_AVAILABLE', 'There is no window.')
    action(window)
    return success()
  }

  const openPage = rateLimited(
    (id: string, path: string) => preview.openExternal(id, path),
    EXTERNAL_OPEN_COOLDOWN_MS,
  )

  const handlers: IpcHandlers = {
    [IPC_INVOKE.windowMinimize]: () => onWindow((window) => window.minimize()),
    [IPC_INVOKE.windowToggleMaximize]: () =>
      onWindow((window) => (window.isMaximized() ? window.unmaximize() : window.maximize())),
    [IPC_INVOKE.windowClose]: () => onWindow((window) => window.close()),
    [IPC_INVOKE.windowIsMaximized]: () => success(getWindow()?.isMaximized() ?? false),
    [IPC_INVOKE.windowSetUnsavedCount]: (count) => {
      closeGuard.setUnsavedCount(count)
      return success()
    },
    [IPC_INVOKE.windowFinishClose]: (requestId, allSaved) =>
      closeGuard.finishClose(requestId, allSaved)
        ? success()
        : failure('NOT_FOUND', 'There is no pending close request.'),
    [IPC_INVOKE.windowRunClipboardCommand]: (command) => {
      const window = getWindow()
      return window === null
        ? failure('NOT_AVAILABLE', 'There is no window.')
        : runClipboardCommand(window, userInput, command)
    },
    [IPC_INVOKE.windowToggleDevTools]: () =>
      app.isPackaged
        ? failure('NOT_AVAILABLE', 'Developer tools are not available in this build.')
        : onWindow((window) => window.webContents.toggleDevTools()),
    [IPC_INVOKE.windowZoom]: (action) => {
      const window = getWindow()
      if (window === null) return failure('NOT_AVAILABLE', 'There is no window.')
      const current = window.webContents.getZoomLevel()
      const next =
        action === 'reset'
          ? 0
          : Math.max(-3, Math.min(4, Number((current + (action === 'in' ? 0.5 : -0.5)).toFixed(2))))
      window.webContents.setZoomLevel(next)
      return success(next)
    },
    [IPC_INVOKE.workspaceOpenFolder]: () => workspace.openFolder(),
    [IPC_INVOKE.workspaceProjectLocation]: (choose) => workspace.projectLocation(choose),
    [IPC_INVOKE.workspaceCreateProject]: (name, platforms) =>
      workspace.createProject(name, platforms),
    [IPC_INVOKE.workspacePickFile]: (id) => workspace.pickFile(id),
    [IPC_INVOKE.workspacePickSavePath]: (id, path) => workspace.pickSavePath(id, path),
    [IPC_INVOKE.workspaceOpenRecent]: (recentId) => workspace.openRecent(recentId),
    [IPC_INVOKE.workspaceRestore]: () => workspace.restore(),
    [IPC_INVOKE.workspaceCloseFolder]: (id) => workspace.closeFolder(id),
    [IPC_INVOKE.workspaceGetRecentFolders]: () => workspace.getRecentFolders(),
    [IPC_INVOKE.workspaceSaveSession]: (id, session) => workspace.saveSession(id, session),
    [IPC_INVOKE.workspaceConfirmUnsaved]: async (count) => {
      const choice = await closeGuard.confirm(count, workspace.hasOpenFolder())
      return choice === null
        ? failure('NOT_AVAILABLE', 'Another dialog is already open.')
        : success(choice)
    },
    [IPC_INVOKE.workspaceListDirectory]: (id, path) => workspace.listDirectory(id, path),
    [IPC_INVOKE.workspaceReadFile]: (id, path) => workspace.readFile(id, path),
    [IPC_INVOKE.workspaceWriteFile]: (id, request) => workspace.writeFile(id, request),
    [IPC_INVOKE.workspaceCreateFile]: (id, path) => workspace.createFile(id, path),
    [IPC_INVOKE.workspaceCreateDirectory]: (id, path) => workspace.createDirectory(id, path),
    [IPC_INVOKE.workspaceRenameEntry]: (id, path, name) => workspace.renameEntry(id, path, name),
    [IPC_INVOKE.workspaceTrashEntry]: (id, path) => workspace.trashEntry(id, path),
    [IPC_INVOKE.previewStart]: (id, path) => preview.start(id, path),
    [IPC_INVOKE.previewOpenExternal]: openPage,
    [IPC_INVOKE.appGetInfo]: () => success(appInfo()),
    [IPC_INVOKE.appSetLanguage]: (language) => {
      setUiLanguage(language)
      return success()
    },
  }

  const isTrusted = (event: IpcMainInvokeEvent): boolean => {
    // Electron throws when a destroyed window or a disposed frame is accessed.
    try {
      const window = getWindow()
      const frame = event.senderFrame
      if (window === null || frame === null) return false
      return isTrustedSender(
        {
          isOwnWindow: event.sender === window.webContents,
          isMainFrame: frame === window.webContents.mainFrame,
          url: frame.url,
        },
        rendererOrigin,
      )
    } catch {
      return false
    }
  }

  for (const channel of IPC_INVOKE_ALLOWLIST) {
    ipcMain.handle(channel, (event, ...args: unknown[]) =>
      guardedInvoke(channel, isTrusted(event), args, handlers, (error) =>
        console.error(`IPC handler failed: ${channel}`, error),
      ),
    )
  }

  return <M>(domain: ToolDomain<M>): void => {
    for (const channel of domain.allowlist) {
      const name = String(channel)
      ipcMain.handle(name, (event, ...args: unknown[]) =>
        guardedToolInvoke(domain, channel, isTrusted(event), args, (error) =>
          console.error(`IPC handler failed: ${name}`, error),
        ),
      )
    }
  }
}
