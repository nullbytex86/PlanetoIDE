/** The frameless main window. */
import { join } from 'node:path'
import { app, BrowserWindow, screen } from 'electron'
import { IPC_EVENT } from '@shared/ipc-channels'
import { isActivationKey, isActivationPointer, type InputGate } from './core/clipboard'
import type { CloseGuard } from './core/close-guard'
import { windowSizes } from './core/window-bounds'

/** `--color-bg` of the design tokens, painted before the renderer is ready. */
const BACKGROUND_COLOR = '#121316'
const isMac = process.platform === 'darwin'

/** `onDocumentGone`: the main frame has a new document, or the renderer process died. */
export function createMainWindow(
  entryUrl: string,
  closeGuard: CloseGuard,
  onDocumentGone: () => void,
  userInput: InputGate,
): BrowserWindow {
  const { initial, minimum } = windowSizes(screen.getPrimaryDisplay().workAreaSize)

  const window = new BrowserWindow({
    ...initial,
    minWidth: minimum.width,
    minHeight: minimum.height,
    title: 'PlanetoIDE',
    icon: join(app.getAppPath(), 'build', 'icon.png'),
    // macOS keeps its own window buttons, centred in the title bar of the interface.
    ...(isMac
      ? { titleBarStyle: 'hidden' as const, trafficLightPosition: { x: 12, y: 11 } }
      : { frame: false }),
    show: false,
    backgroundColor: BACKGROUND_COLOR,
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/index.cjs'),
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      nodeIntegration: false,
      nodeIntegrationInWorker: false,
      nodeIntegrationInSubFrames: false,
      webviewTag: false,
      // The spellchecker would download dictionaries from a remote server.
      spellcheck: false,
      devTools: !app.isPackaged,
    },
  })

  window.once('ready-to-show', () => window.show())

  closeGuard.reset()
  window.on('close', (event) => {
    if (closeGuard.handleClose()) event.preventDefault()
  })
  // A new document starts with nothing unsaved. `did-navigate` covers the main frame only, and
  // only navigations that happen: a blocked one must not disarm the guard.
  window.webContents.on('did-navigate', () => {
    userInput.reset()
    closeGuard.reset()
    onDocumentGone()
  })

  const reportMaximized = (): void => {
    window.webContents.send(IPC_EVENT.windowMaximizedChange, window.isMaximized())
  }
  window.on('maximize', reportMaximized)
  window.on('unmaximize', reportMaximized)

  // Only real input reaches these events; the page cannot fake it with DOM events.
  userInput.reset()
  window.webContents.on('input-event', (_event, input) => {
    if (isActivationPointer(input.type)) userInput.note()
  })
  window.webContents.on('before-input-event', (_event, input) => {
    if (isActivationKey(input)) userInput.note()
  })
  window.on('blur', () => userInput.reset())

  // There is no application menu, so the developer tools need their own shortcut.
  if (!app.isPackaged) {
    window.webContents.on('before-input-event', (event, input) => {
      // Not F12: that is Go to Definition in the editor.
      const toggle =
        (isMac ? input.meta : input.control) && input.shift && input.key.toLowerCase() === 'i'
      if (input.type === 'keyDown' && toggle) {
        event.preventDefault()
        window.webContents.toggleDevTools()
      }
    })
  }

  window.webContents.on('render-process-gone', (_event, details) => {
    console.error(`Renderer process gone: ${details.reason}`)
    userInput.reset()
    closeGuard.reset()
    onDocumentGone()
  })

  window.loadURL(entryUrl).catch((error: unknown) => {
    console.error('Failed to load the renderer', error)
    // `ready-to-show` may never fire; a hidden window would leave a process nobody can close.
    if (!window.isDestroyed()) window.show()
  })

  return window
}
