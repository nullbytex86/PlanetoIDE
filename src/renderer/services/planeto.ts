import type { OperationResult, PlanetoApi } from '@shared/types'
import { tr } from '../i18n/tr'

/** `false` in a plain browser, where no preload script exposes `window.planeto`. */
export const isDesktop = window.planeto !== undefined

function notAvailable<T>(): Promise<OperationResult<T>> {
  return Promise.resolve({
    ok: false,
    error: { code: 'NOT_AVAILABLE', message: tr('Only available in the desktop app.') },
  })
}

/** Browser fallback: every operation reports that it cannot be done. */
const browserApi: PlanetoApi = {
  window: {
    minimize: () => notAvailable(),
    toggleMaximize: () => notAvailable(),
    close: () => notAvailable(),
    isMaximized: () => notAvailable(),
    onMaximizedChange: () => () => {},
    setUnsavedCount: () => notAvailable(),
    onSaveAllRequested: () => () => {},
    finishClose: () => notAvailable(),
    runClipboardCommand: () => notAvailable(),
    toggleDevTools: () => notAvailable(),
    zoom: () => notAvailable(),
  },
  workspace: {
    openFolder: () => notAvailable(),
    projectLocation: () => notAvailable(),
    createProject: () => notAvailable(),
    pickFile: () => notAvailable(),
    pickSavePath: () => notAvailable(),
    openRecent: () => notAvailable(),
    restore: () => notAvailable(),
    closeFolder: () => notAvailable(),
    getRecentFolders: () => notAvailable(),
    saveSession: () => notAvailable(),
    confirmUnsaved: () => notAvailable(),
    listDirectory: () => notAvailable(),
    readFile: () => notAvailable(),
    writeFile: () => notAvailable(),
    createFile: () => notAvailable(),
    createDirectory: () => notAvailable(),
    renameEntry: () => notAvailable(),
    trashEntry: () => notAvailable(),
    onChange: () => () => {},
  },
  preview: { start: () => notAvailable(), openExternal: () => notAvailable() },
  app: { getInfo: () => notAvailable(), setLanguage: () => notAvailable() },
}

export const planeto: PlanetoApi = window.planeto ?? browserApi
