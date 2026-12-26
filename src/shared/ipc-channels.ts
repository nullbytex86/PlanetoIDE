/**
 * IPC contract v1.3.
 *
 * Preload exposes one function per channel (`PlanetoApi`), never a generic `invoke(channel)`.
 * Main validates the sender and arguments of every request, and answers failures with
 * `OperationResult` (`UNAUTHORIZED_SENDER`, `INVALID_ARGUMENT`) instead of rejecting.
 *
 * This file holds the core channels. Each developer tool (terminal, search, git, language) has its
 * own maps and allowlists in its domain file, under the same rules; `Tool*Map` joins their types.
 */
import type { AccountEventMap, AccountInvokeMap } from './account'
import type { AiEventMap, AiInvokeMap } from './ai'
import type { DiscordEventMap, DiscordInvokeMap } from './discord'
import type { GitEventMap, GitInvokeMap } from './git'
import type { LanguageEventMap, LanguageInvokeMap } from './language'
import type { MapInvokeMap } from './map'
import type { ProjectContent } from './mobile'
import type { MusicInvokeMap } from './music'
import type { SearchEventMap, SearchInvokeMap } from './search'
import type { SkillsInvokeMap } from './skills'
import type { TasksEventMap, TasksInvokeMap } from './tasks'
import type { TerminalEventMap, TerminalInvokeMap } from './terminal'
import type { UpdatesEventMap, UpdatesInvokeMap } from './updates'
import type { XcodeEventMap, XcodeInvokeMap } from './xcode'
import type { AppEventMap, AppInvokeMap } from './app'
import type {
  AppLocale,
  AppInfo,
  ClipboardCommand,
  DirectoryListing,
  OpenedWorkspace,
  OperationResult,
  PickedSavePath,
  RecentFolder,
  TextFile,
  UnsavedChoice,
  WorkspaceChange,
  WorkspacePath,
  WorkspaceSession,
  WriteFileOutcome,
  WriteFileRequest,
  ZoomAction,
} from './types'

/** Renderer -> main, `ipcRenderer.invoke` / `ipcMain.handle`. */
export const IPC_INVOKE = {
  windowMinimize: 'window:minimize',
  windowToggleMaximize: 'window:toggle-maximize',
  windowClose: 'window:close',
  windowIsMaximized: 'window:is-maximized',
  windowSetUnsavedCount: 'window:set-unsaved-count',
  windowFinishClose: 'window:finish-close',
  windowRunClipboardCommand: 'window:run-clipboard-command',
  windowToggleDevTools: 'window:toggle-dev-tools',
  windowZoom: 'window:zoom',
  workspaceOpenFolder: 'workspace:open-folder',
  workspaceCreateProject: 'workspace:create-project',
  workspaceProjectLocation: 'workspace:project-location',
  workspaceOpenRecent: 'workspace:open-recent',
  workspaceRestore: 'workspace:restore',
  workspaceCloseFolder: 'workspace:close-folder',
  workspaceGetRecentFolders: 'workspace:get-recent-folders',
  workspaceSaveSession: 'workspace:save-session',
  workspaceConfirmUnsaved: 'workspace:confirm-unsaved',
  workspacePickFile: 'workspace:pick-file',
  workspacePickSavePath: 'workspace:pick-save-path',
  workspaceListDirectory: 'workspace:list-directory',
  workspaceReadFile: 'workspace:read-file',
  workspaceWriteFile: 'workspace:write-file',
  workspaceCreateFile: 'workspace:create-file',
  workspaceCreateDirectory: 'workspace:create-directory',
  workspaceRenameEntry: 'workspace:rename-entry',
  workspaceTrashEntry: 'workspace:trash-entry',
  previewStart: 'preview:start',
  previewOpenExternal: 'preview:open-external',
  appGetInfo: 'app:get-info',
  appSetLanguage: 'app:set-language',
} as const

/** Main -> renderer, `webContents.send` / `ipcRenderer.on`. */
export const IPC_EVENT = {
  windowMaximizedChange: 'window:maximized-change',
  windowSaveAllRequested: 'window:save-all-requested',
  workspaceChange: 'workspace:change',
} as const

/** `args` is the exact argument tuple; main rejects any other argument count or type. */
export interface IpcInvokeMap {
  [IPC_INVOKE.windowMinimize]: { args: []; result: OperationResult }
  [IPC_INVOKE.windowToggleMaximize]: { args: []; result: OperationResult }
  [IPC_INVOKE.windowClose]: { args: []; result: OperationResult }
  [IPC_INVOKE.windowIsMaximized]: { args: []; result: OperationResult<boolean> }
  [IPC_INVOKE.windowSetUnsavedCount]: { args: [count: number]; result: OperationResult }
  [IPC_INVOKE.windowFinishClose]: {
    args: [requestId: number, allSaved: boolean]
    result: OperationResult
  }
  [IPC_INVOKE.windowRunClipboardCommand]: {
    args: [command: ClipboardCommand]
    result: OperationResult
  }
  [IPC_INVOKE.windowToggleDevTools]: { args: []; result: OperationResult }
  [IPC_INVOKE.windowZoom]: { args: [action: ZoomAction]; result: OperationResult<number> }
  [IPC_INVOKE.workspaceOpenFolder]: { args: []; result: OperationResult<OpenedWorkspace> }
  [IPC_INVOKE.workspaceProjectLocation]: {
    args: [choose: boolean]
    result: OperationResult<string>
  }
  [IPC_INVOKE.workspaceCreateProject]: {
    args: [name: string, content: ProjectContent]
    result: OperationResult<OpenedWorkspace>
  }
  [IPC_INVOKE.workspaceOpenRecent]: {
    args: [recentId: string]
    result: OperationResult<OpenedWorkspace>
  }
  [IPC_INVOKE.workspaceRestore]: { args: []; result: OperationResult<OpenedWorkspace | null> }
  [IPC_INVOKE.workspaceCloseFolder]: { args: [workspaceId: string]; result: OperationResult }
  [IPC_INVOKE.workspaceGetRecentFolders]: {
    args: []
    result: OperationResult<readonly RecentFolder[]>
  }
  [IPC_INVOKE.workspaceSaveSession]: {
    args: [workspaceId: string, session: WorkspaceSession]
    result: OperationResult
  }
  [IPC_INVOKE.workspaceConfirmUnsaved]: {
    args: [count: number]
    result: OperationResult<UnsavedChoice>
  }
  [IPC_INVOKE.workspacePickFile]: {
    args: [workspaceId: string]
    result: OperationResult<WorkspacePath>
  }
  [IPC_INVOKE.workspacePickSavePath]: {
    args: [workspaceId: string, suggestedPath: WorkspacePath]
    result: OperationResult<PickedSavePath>
  }
  [IPC_INVOKE.workspaceListDirectory]: {
    args: [workspaceId: string, path: WorkspacePath]
    result: OperationResult<DirectoryListing>
  }
  [IPC_INVOKE.workspaceReadFile]: {
    args: [workspaceId: string, path: WorkspacePath]
    result: OperationResult<TextFile>
  }
  [IPC_INVOKE.workspaceWriteFile]: {
    args: [workspaceId: string, request: WriteFileRequest]
    result: OperationResult<WriteFileOutcome>
  }
  [IPC_INVOKE.workspaceCreateFile]: {
    args: [workspaceId: string, path: WorkspacePath]
    result: OperationResult
  }
  [IPC_INVOKE.workspaceCreateDirectory]: {
    args: [workspaceId: string, path: WorkspacePath]
    result: OperationResult
  }
  [IPC_INVOKE.workspaceRenameEntry]: {
    args: [workspaceId: string, path: WorkspacePath, newName: string]
    result: OperationResult<WorkspacePath>
  }
  [IPC_INVOKE.workspaceTrashEntry]: {
    args: [workspaceId: string, path: WorkspacePath]
    result: OperationResult
  }
  [IPC_INVOKE.previewStart]: { args: [workspaceId: string, path: string]; result: OperationResult }
  [IPC_INVOKE.previewOpenExternal]: {
    args: [workspaceId: string, path: string]
    result: OperationResult
  }
  [IPC_INVOKE.appGetInfo]: { args: []; result: OperationResult<AppInfo> }
  [IPC_INVOKE.appSetLanguage]: { args: [language: AppLocale]; result: OperationResult }
}

export interface IpcEventMap {
  [IPC_EVENT.windowMaximizedChange]: { args: [isMaximized: boolean] }
  [IPC_EVENT.windowSaveAllRequested]: { args: [requestId: number] }
  [IPC_EVENT.workspaceChange]: { args: [change: WorkspaceChange] }
}

export type IpcInvokeChannel = keyof IpcInvokeMap
export type IpcEventChannel = keyof IpcEventMap

/** Channels of the developer tools (v1.2). */
export interface ToolInvokeMap
  extends
    TerminalInvokeMap,
    SearchInvokeMap,
    GitInvokeMap,
    LanguageInvokeMap,
    MapInvokeMap,
    AiInvokeMap,
    TasksInvokeMap,
    SkillsInvokeMap,
    MusicInvokeMap,
    UpdatesInvokeMap,
    AccountInvokeMap,
    AppInvokeMap,
    DiscordInvokeMap,
    XcodeInvokeMap {}

export interface ToolEventMap
  extends
    TerminalEventMap,
    SearchEventMap,
    GitEventMap,
    LanguageEventMap,
    AiEventMap,
    TasksEventMap,
    UpdatesEventMap,
    AccountEventMap,
    AppEventMap,
    DiscordEventMap,
    XcodeEventMap {}

/**
 * Explicit allowlists, spelled out so that exposing a new channel is a deliberate, reviewable step.
 * Main registers handlers for exactly these channels.
 */
export const IPC_INVOKE_ALLOWLIST: readonly IpcInvokeChannel[] = [
  IPC_INVOKE.windowMinimize,
  IPC_INVOKE.windowToggleMaximize,
  IPC_INVOKE.windowClose,
  IPC_INVOKE.windowIsMaximized,
  IPC_INVOKE.windowSetUnsavedCount,
  IPC_INVOKE.windowFinishClose,
  IPC_INVOKE.windowRunClipboardCommand,
  IPC_INVOKE.windowToggleDevTools,
  IPC_INVOKE.windowZoom,
  IPC_INVOKE.workspaceOpenFolder,
  IPC_INVOKE.workspaceCreateProject,
  IPC_INVOKE.workspaceProjectLocation,
  IPC_INVOKE.workspaceOpenRecent,
  IPC_INVOKE.workspaceRestore,
  IPC_INVOKE.workspaceCloseFolder,
  IPC_INVOKE.workspaceGetRecentFolders,
  IPC_INVOKE.workspaceSaveSession,
  IPC_INVOKE.workspaceConfirmUnsaved,
  IPC_INVOKE.workspacePickFile,
  IPC_INVOKE.workspacePickSavePath,
  IPC_INVOKE.workspaceListDirectory,
  IPC_INVOKE.workspaceReadFile,
  IPC_INVOKE.workspaceWriteFile,
  IPC_INVOKE.workspaceCreateFile,
  IPC_INVOKE.workspaceCreateDirectory,
  IPC_INVOKE.workspaceRenameEntry,
  IPC_INVOKE.workspaceTrashEntry,
  IPC_INVOKE.previewStart,
  IPC_INVOKE.previewOpenExternal,
  IPC_INVOKE.appGetInfo,
  IPC_INVOKE.appSetLanguage,
]

export const IPC_EVENT_ALLOWLIST: readonly IpcEventChannel[] = [
  IPC_EVENT.windowMaximizedChange,
  IPC_EVENT.windowSaveAllRequested,
  IPC_EVENT.workspaceChange,
]
