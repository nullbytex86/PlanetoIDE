/** Main process entry: application lifecycle and wiring. */
import { join } from 'node:path'
import { app, BrowserWindow, dialog, Menu } from 'electron'
import { IPC_EVENT } from '@shared/ipc-channels'
import { PREVIEW_DEMO_HOST } from '@shared/preview-protocol'
import { createInputGate } from './core/clipboard'
import { createCloseGuard } from './core/close-guard'
import { APP_ENTRY_URL, APP_ORIGIN, originOf, resolveDevServerUrl } from './core/origins'
import { createDomainHost, createToolContext, type ToolContextPorts } from './core/tool-domain'
import { createAiDomain } from './ai'
import { createDiscordDomain, type DiscordDomain } from './discord'
import { createGitDomain } from './git'
import { registerIpc } from './ipc'
import { createLanguageDomain } from './language'
import { createMapDomain } from './map'
import { createMusicDomain } from './music'
import { handleProtocols, registerSchemes } from './protocol'
import { createSearchDomain } from './search'
import { hardenSession, restrictWebContents } from './security'
import { createSkillsDomain } from './skills'
import { createTasksDomain } from './tasks'
import { createTerminalDomain } from './terminal'
import { createUpdatesDomain, type UpdatesDomain } from './updates'
import { showUnsavedDialog } from './unsaved-dialog'
import { createMainWindow } from './window'
import { createWorkspaceManager, type WorkspaceManager } from './workspace/workspace-manager'

const devServer = resolveDevServerUrl(process.env['ELECTRON_RENDERER_URL'], app.isPackaged)
const entryUrl = devServer?.href ?? APP_ENTRY_URL
const rendererOrigin = originOf(entryUrl) ?? APP_ORIGIN

let mainWindow: BrowserWindow | null = null
let workspace: WorkspaceManager | null = null
let discord: DiscordDomain | null = null
let updates: UpdatesDomain | null = null
let restartRequested = false

const closeGuard = createCloseGuard({
  askUnsaved: (count, canSave) => showUnsavedDialog(mainWindow, count, canSave),
  requestSaveAll: (requestId) =>
    mainWindow?.webContents.send(IPC_EVENT.windowSaveAllRequested, requestId),
  closeWindow: () => mainWindow?.close(),
  closeAbandoned: () => {
    restartRequested = false
  },
})

const userInput = createInputGate()

const domains = createDomainHost((error) => console.error('A tool domain failed', error))

/** An event of a developer tool; dropped when there is no window to receive it. */
function sendToRenderer(channel: string, payload: unknown): void {
  if (mainWindow === null || mainWindow.isDestroyed()) return
  mainWindow.webContents.send(channel, payload)
}

function openMainWindow(): void {
  const window = createMainWindow(entryUrl, closeGuard, () => workspace?.suspend(), userInput)
  window.on('closed', () => {
    mainWindow = null
    workspace?.dispose()
  })
  mainWindow = window
}

function start(): void {
  // Both must happen before `app` is ready.
  app.enableSandbox()
  registerSchemes()
  restrictWebContents(rendererOrigin)

  app.on('second-instance', () => {
    if (mainWindow === null) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.focus()
  })
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
  // Discord must stop showing the project before the process ends.
  app.on('will-quit', (event) => {
    if (discord === null) return
    event.preventDefault()
    const closing = discord
    discord = null
    void closing.dispose().finally(() => app.quit())
  })
  // Every window is closed here: the only safe moment to replace the app's own files.
  app.on('quit', () => {
    try {
      updates?.applyPendingUpdate()
    } catch (error) {
      console.error('The update was not applied', error)
      dialog.showErrorBox('Aktualizacja PlanetoIDE', String(error))
    }
    if (restartRequested) app.relaunch()
  })
  app.on('activate', () => {
    if (app.isReady() && mainWindow === null) openMainWindow()
  })

  app
    .whenReady()
    .then(() => {
      app.setAppUserModelId('com.planetoide.app')
      Menu.setApplicationMenu(null)

      const previewDirectory = join(app.getAppPath(), 'examples', PREVIEW_DEMO_HOST)
      hardenSession(devServer)
      handleProtocols({
        rendererDirectory: join(import.meta.dirname, '../renderer'),
        previewDirectory,
        devServer,
      })
      const manager = createWorkspaceManager({
        getWindow: () => mainWindow,
        userDataDirectory: app.getPath('userData'),
        emitChange: (change) => {
          sendToRenderer(IPC_EVENT.workspaceChange, change)
          domains.filesChanged(change)
        },
        onOpened: domains.opened,
        onClosed: domains.closed,
      })
      workspace = manager
      const registerToolDomain = registerIpc({
        getWindow: () => mainWindow,
        rendererOrigin,
        previewDirectory,
        workspace: manager,
        closeGuard,
        userInput,
      })
      const ports: ToolContextPorts = {
        getWorkspace: manager.getToolWorkspace,
        send: sendToRenderer,
        confirm: manager.confirm,
        trash: manager.trash,
      }
      domains.install(() => createTerminalDomain(createToolContext(ports)), registerToolDomain)
      domains.install(() => createSearchDomain(createToolContext(ports)), registerToolDomain)
      domains.install(() => createGitDomain(createToolContext(ports)), registerToolDomain)
      domains.install(() => createLanguageDomain(createToolContext(ports)), registerToolDomain)
      domains.install(() => createMapDomain(createToolContext(ports)), registerToolDomain)
      domains.install(
        () => createAiDomain(createToolContext(ports), app.getPath('userData')),
        registerToolDomain,
      )
      domains.install(() => createTasksDomain(app.getPath('userData')), registerToolDomain)
      domains.install(
        () => createSkillsDomain(app.getPath('userData'), () => mainWindow),
        registerToolDomain,
      )
      domains.install(() => createMusicDomain(() => mainWindow), registerToolDomain)
      domains.install(() => {
        updates = createUpdatesDomain(createToolContext(ports), app.getPath('userData'), {
          requestRestart: () => {
            restartRequested = true
            app.quit()
          },
        })
        return updates
      }, registerToolDomain)
      domains.install(() => {
        discord = createDiscordDomain(createToolContext(ports))
        return discord
      }, registerToolDomain)
      openMainWindow()
    })
    .catch((error: unknown) => {
      console.error('Startup failed', error)
      app.exit(1)
    })
}

if (app.requestSingleInstanceLock()) start()
else app.quit()
