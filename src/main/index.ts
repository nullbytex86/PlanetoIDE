/** Main process entry: application lifecycle and wiring. */
import { dirname, join } from 'node:path'
import { app, BrowserWindow, dialog, Menu, shell } from 'electron'
import { IPC_EVENT } from '@shared/ipc-channels'
import { APP_EVENT } from '@shared/app'
import { createAppDomain } from './app-domain'
import { createInputGate } from './core/clipboard'
import { createCloseGuard } from './core/close-guard'
import { requestedFolder, type LaunchRequest } from './core/launch-arguments'
import { createLogger } from './core/logger'
import { APP_ENTRY_URL, APP_ORIGIN, originOf, resolveDevServerUrl } from './core/origins'
import { createDomainHost, createToolContext, type ToolContextPorts } from './core/tool-domain'
import { createAiDomain } from './ai'
import { createDiscordDomain, type DiscordDomain } from './discord'
import { isPolishUi } from './core/language'
import { createGitDomain } from './git'
import { registerIpc } from './ipc'
import { createLanguageDomain } from './language'
import { createMapDomain } from './map'
import { createMusicDomain } from './music'
import { createPreview } from './preview'
import { handleProtocols, registerSchemes } from './protocol'
import { createSearchDomain } from './search'
import { hardenSession, restrictWebContents } from './security'
import { createSkillsDomain } from './skills'
import { createTasksDomain } from './tasks'
import { createTerminalDomain } from './terminal'
import { createUpdatesDomain, type UpdatesDomain } from './updates'
import { showUnsavedDialog } from './unsaved-dialog'
import { createMainWindow } from './window'
import { createBackupStore } from './workspace/backups'
import { createWorkspaceManager, type WorkspaceManager } from './workspace/workspace-manager'

const devServer = resolveDevServerUrl(process.env['ELECTRON_RENDERER_URL'], app.isPackaged)
const entryUrl = devServer?.href ?? APP_ENTRY_URL
const rendererOrigin = originOf(entryUrl) ?? APP_ORIGIN
/** Arguments of the executable itself: one for the installed app, two for `electron .`. */
const OWN_ARGUMENTS = app.isPackaged ? 1 : 2
/** How long the window has to stay up before an update counts as successful. */
const HEALTHY_AFTER_MS = 5_000

const logDirectory = join(app.getPath('userData'), 'logs')
const mainLog = createLogger(logDirectory, 'main')
for (const level of ['warn', 'error'] as const) {
  const original = console[level].bind(console)
  console[level] = (...values: unknown[]) => {
    original(...values)
    mainLog[level](...values)
  }
}

let mainWindow: BrowserWindow | null = null
let workspace: WorkspaceManager | null = null
let discord: DiscordDomain | null = null
let updates: UpdatesDomain | null = null
let restartRequested = false

const backups = createBackupStore(app.getPath('userData'))

const closeGuard = createCloseGuard({
  askUnsaved: (count, canSave) => showUnsavedDialog(mainWindow, count, canSave),
  requestSaveAll: (requestId) =>
    mainWindow?.webContents.send(IPC_EVENT.windowSaveAllRequested, requestId),
  closeWindow: () => mainWindow?.close(),
  // Saved or given up on by choice: there is nothing left to recover.
  closingCleanly: () => {
    const folder = workspace?.folderId()
    if (folder) backups.discard(folder)
  },
  closeAbandoned: () => {
    restartRequested = false
    updates?.cancelInstall()
  },
})

const userInput = createInputGate()

const domains = createDomainHost((error) => console.error('A tool domain failed', error))

/** An event of a developer tool; dropped when there is no window to receive it. */
function sendToRenderer(channel: string, payload: unknown): void {
  if (mainWindow === null || mainWindow.isDestroyed()) return
  mainWindow.webContents.send(channel, payload)
}

let crashReloadUsed = false
/** The interface has rendered; a loaded page alone says nothing about whether it works. */
let interfaceUp = false
let healthyTimer: ReturnType<typeof setTimeout> | null = null

function interfaceReady(): void {
  interfaceUp = true
  healthyTimer ??= setTimeout(() => updates?.markHealthy(), HEALTHY_AFTER_MS)
}

function interfaceLost(): void {
  interfaceUp = false
  if (healthyTimer !== null) clearTimeout(healthyTimer)
  healthyTimer = null
}

function openMainWindow(): void {
  const window = createMainWindow(entryUrl, closeGuard, () => workspace?.suspend(), userInput)
  // A crashed interface is loaded again, once; the folder and its tabs are restored by it.
  window.webContents.on('render-process-gone', (_event, details) => {
    console.error('The window process ended', details.reason)
    if (details.reason !== 'clean-exit') interfaceLost()
    if (details.reason === 'clean-exit' || crashReloadUsed || window.isDestroyed()) return
    crashReloadUsed = true
    window.webContents.reload()
  })
  window.on('closed', () => {
    // A working window that the user closes early is not a failed start.
    if (interfaceUp) updates?.markHealthy()
    interfaceLost()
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

  app.on('second-instance', (_event, _argv, _directory, data) => {
    if (mainWindow === null) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.focus()
    const folder = requestedFolder(data as LaunchRequest, OWN_ARGUMENTS)
    if (folder === null) return
    workspace?.requestOpen(folder)
    sendToRenderer(APP_EVENT.openRequest, Date.now())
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
    // Not from inside this event: with nothing to clear `dispose` settles in the same turn, and
    // Electron ignores a `quit` made while `will-quit` is still being handled.
    void closing.dispose().finally(() => setImmediate(() => app.quit()))
  })
  // Every window is closed here: the only safe moment to replace the app's own files.
  app.on('quit', () => {
    try {
      updates?.applyOnQuit()
    } catch (error) {
      console.error('The update was not applied', error)
      dialog.showErrorBox('PlanetoIDE', String(error))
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

      hardenSession(devServer)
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
      const preview = createPreview({
        getWorkspace: manager.getToolWorkspace,
        confirm: manager.confirm,
        openPath: (path) => shell.openPath(path),
        isPolish: isPolishUi,
      })
      handleProtocols({
        rendererDirectory: join(import.meta.dirname, '../renderer'),
        previewFile: preview.file,
        devServer,
      })
      const launchFolder = requestedFolder(
        { argv: process.argv, cwd: process.cwd() },
        OWN_ARGUMENTS,
      )
      if (launchFolder !== null) manager.requestOpen(launchFolder)
      // Started from a project (`planeto .`, Explorer), the app must not look for programs in it.
      process.chdir(dirname(process.execPath))
      const registerToolDomain = registerIpc({
        getWindow: () => mainWindow,
        rendererOrigin,
        preview,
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
      domains.install(
        () => createTasksDomain(createToolContext(ports), app.getPath('userData')),
        registerToolDomain,
      )
      domains.install(
        () => createSkillsDomain(app.getPath('userData'), () => mainWindow),
        registerToolDomain,
      )
      domains.install(() => createMusicDomain(() => mainWindow), registerToolDomain)
      domains.install(() => createAppDomain(manager, backups), registerToolDomain)
      domains.install(() => {
        updates = createUpdatesDomain(createToolContext(ports), app.getPath('userData'), {
          log: createLogger(logDirectory, 'updater'),
          logDirectory,
          interfaceReady,
          requestQuit: () => app.quit(),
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

// The single instance lock is already held by `bootstrap.ts`.
start()
