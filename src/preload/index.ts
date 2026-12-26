/**
 * Exposes exactly `PlanetoApi` as `window.planeto`. Runs sandboxed; bundled into one CJS file.
 * Neither `ipcRenderer` nor Electron events ever reach the page.
 */
import { contextBridge } from 'electron'
import { IPC_EVENT, IPC_INVOKE } from '@shared/ipc-channels'
import type { PlanetoApi, WorkspaceChange } from '@shared/types'
import { invoke, subscribe } from './bridge'
import { accountApi } from './account'
import { aiApi } from './ai'
import { discordApi } from './discord'
import { gitApi } from './git'
import { languageApi } from './language'
import { mapApi } from './map'
import { musicApi } from './music'
import { searchApi } from './search'
import { skillsApi } from './skills'
import { xcodeApi } from './xcode'
import { tasksApi } from './tasks'
import { terminalApi } from './terminal'
import { updatesApi } from './updates'
import { systemApi } from './app'

const isBoolean = (value: unknown): value is boolean => typeof value === 'boolean'

const isRequestId = (value: unknown): value is number => Number.isSafeInteger(value)

function isWorkspaceChange(value: unknown): value is WorkspaceChange {
  if (typeof value !== 'object' || value === null) return false
  if (!('type' in value) || !('workspaceId' in value)) return false
  if (typeof value.workspaceId !== 'string') return false
  if (value.type === 'overflow' || value.type === 'unavailable') return true
  return (
    value.type === 'changed' &&
    'paths' in value &&
    Array.isArray(value.paths) &&
    value.paths.every((path) => typeof path === 'string')
  )
}

const api: PlanetoApi = {
  window: {
    minimize: () => invoke(IPC_INVOKE.windowMinimize),
    toggleMaximize: () => invoke(IPC_INVOKE.windowToggleMaximize),
    close: () => invoke(IPC_INVOKE.windowClose),
    isMaximized: () => invoke(IPC_INVOKE.windowIsMaximized),
    onMaximizedChange: (listener) =>
      subscribe(IPC_EVENT.windowMaximizedChange, isBoolean, listener),
    setUnsavedCount: (count) => invoke(IPC_INVOKE.windowSetUnsavedCount, count),
    onSaveAllRequested: (listener) =>
      subscribe(IPC_EVENT.windowSaveAllRequested, isRequestId, listener),
    finishClose: (requestId, allSaved) => invoke(IPC_INVOKE.windowFinishClose, requestId, allSaved),
    runClipboardCommand: (command) => invoke(IPC_INVOKE.windowRunClipboardCommand, command),
    toggleDevTools: () => invoke(IPC_INVOKE.windowToggleDevTools),
    zoom: (action) => invoke(IPC_INVOKE.windowZoom, action),
  },
  workspace: {
    openFolder: () => invoke(IPC_INVOKE.workspaceOpenFolder),
    projectLocation: (choose) => invoke(IPC_INVOKE.workspaceProjectLocation, choose),
    createProject: (name, platforms) => invoke(IPC_INVOKE.workspaceCreateProject, name, platforms),
    pickFile: (workspaceId) => invoke(IPC_INVOKE.workspacePickFile, workspaceId),
    pickSavePath: (workspaceId, suggestedPath) =>
      invoke(IPC_INVOKE.workspacePickSavePath, workspaceId, suggestedPath),
    openRecent: (recentId) => invoke(IPC_INVOKE.workspaceOpenRecent, recentId),
    restore: () => invoke(IPC_INVOKE.workspaceRestore),
    closeFolder: (workspaceId) => invoke(IPC_INVOKE.workspaceCloseFolder, workspaceId),
    getRecentFolders: () => invoke(IPC_INVOKE.workspaceGetRecentFolders),
    saveSession: (workspaceId, session) =>
      invoke(IPC_INVOKE.workspaceSaveSession, workspaceId, session),
    confirmUnsaved: (count) => invoke(IPC_INVOKE.workspaceConfirmUnsaved, count),
    listDirectory: (workspaceId, path) =>
      invoke(IPC_INVOKE.workspaceListDirectory, workspaceId, path),
    readFile: (workspaceId, path) => invoke(IPC_INVOKE.workspaceReadFile, workspaceId, path),
    writeFile: (workspaceId, request) =>
      invoke(IPC_INVOKE.workspaceWriteFile, workspaceId, request),
    createFile: (workspaceId, path) => invoke(IPC_INVOKE.workspaceCreateFile, workspaceId, path),
    createDirectory: (workspaceId, path) =>
      invoke(IPC_INVOKE.workspaceCreateDirectory, workspaceId, path),
    renameEntry: (workspaceId, path, newName) =>
      invoke(IPC_INVOKE.workspaceRenameEntry, workspaceId, path, newName),
    trashEntry: (workspaceId, path) => invoke(IPC_INVOKE.workspaceTrashEntry, workspaceId, path),
    onChange: (listener) => subscribe(IPC_EVENT.workspaceChange, isWorkspaceChange, listener),
  },
  preview: {
    start: (workspaceId, path) => invoke(IPC_INVOKE.previewStart, workspaceId, path),
    openExternal: (workspaceId, path) => invoke(IPC_INVOKE.previewOpenExternal, workspaceId, path),
  },
  app: {
    getInfo: () => invoke(IPC_INVOKE.appGetInfo),
    setLanguage: (language) => invoke(IPC_INVOKE.appSetLanguage, language),
  },
  // A group that is not implemented is left out, not exposed as `undefined`.
  ...(terminalApi && { terminal: terminalApi }),
  ...(searchApi && { search: searchApi }),
  ...(gitApi && { git: gitApi }),
  ...(languageApi && { language: languageApi }),
  ...(mapApi && { map: mapApi }),
  ...(aiApi && { ai: aiApi }),
  ...(tasksApi && { tasks: tasksApi }),
  ...(skillsApi && { skills: skillsApi }),
  ...(process.platform === 'darwin' && { xcode: xcodeApi }),
  ...(musicApi && { music: musicApi }),
  ...(updatesApi && { updates: updatesApi }),
  account: accountApi,
  system: systemApi,
  discord: discordApi,
}

contextBridge.exposeInMainWorld('planeto', api)
