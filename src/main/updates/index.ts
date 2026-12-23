/** The updates domain: IPC on top of the update service. */
import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { app, shell } from 'electron'
import {
  UPDATES_EVENT,
  UPDATES_INVOKE,
  UPDATES_INVOKE_ALLOWLIST,
  type DeveloperBuildState,
  type UpdatesEventMap,
  type UpdateState,
  type UpdatesInvokeMap,
} from '@shared/updates'
import { failure, success } from '../core/ipc-guard'
import type { Logger } from '../core/logger'
import type { ToolContext, ToolDomain } from '../core/tool-domain'
import { createElectronUpdaterPort } from './electron-updater'
import { isPlanetoSourceFolder, runBuild } from './local-build'
import { createUpdateStore, isPreferencesPatch } from './persistence'
import { createRecovery, updaterCacheDirectory } from './recovery'
import { createUpdateService } from './service'
import { localize } from '../core/localize'
import { isPolishUi } from '../core/language'
import { changelogSection, releaseHistory, translatedHistory, withTranslatedNotes } from './support'

export const REPOSITORY_URL = 'https://github.com/nullbytex86/PlanetoIDE'

export interface UpdatesPorts {
  /** Quits through the normal window closing, so that unsaved files are asked about. */
  requestQuit(): void
  requestRestart(): void
  /** The window has rendered far enough to ask for the update state. */
  interfaceReady(): void
  readonly log: Logger
  readonly logDirectory: string
}

export interface UpdatesDomain extends ToolDomain<UpdatesInvokeMap> {
  applyOnQuit(): void
  cancelInstall(): void
  markHealthy(): void
}

const isEmpty = (args: readonly unknown[]): args is [] => args.length === 0

export function createUpdatesDomain(
  context: ToolContext<UpdatesEventMap>,
  userDataDir: string,
  ports: UpdatesPorts,
): UpdatesDomain {
  const currentVersion = app.getVersion()
  // Only an installed build has `app-update.yml`; unpacked test builds do not update themselves.
  const installed = app.isPackaged && existsSync(join(process.resourcesPath, 'app-update.yml'))

  /** A changelog that ships inside the app. */
  const bundled = (name: string): string => {
    try {
      return readFileSync(join(app.getAppPath(), name), 'utf8')
    } catch (error) {
      ports.log.warn(`Could not read the bundled ${name}`, error)
      return ''
    }
  }
  const changelog = (): string => bundled('CHANGELOG.md')
  /** The state as the interface shows it: in the picked language. */
  const shown = (state: UpdateState): UpdateState =>
    isPolishUi() ? withTranslatedNotes(state, bundled('CHANGELOG.pl.md')) : state

  const service = createUpdateService({
    currentVersion,
    updater: installed ? createElectronUpdaterPort(ports.log) : null,
    store: createUpdateStore(join(userDataDir, 'update-state.json')),
    recovery: createRecovery(userDataDir),
    cacheDirectory: updaterCacheDirectory(
      process.resourcesPath ?? '',
      process.env['LOCALAPPDATA'] ?? userDataDir,
    ),
    localNotes: (version) => changelogSection(changelog(), version),
    // Written by 0.1.0, which did not record the version it ran as.
    hadEarlierVersion: existsSync(join(userDataDir, 'updates-config.json')),
    emit: (state) => context.emit(UPDATES_EVENT.state, shown(state)),
    requestQuit: ports.requestQuit,
  })

  let developer: DeveloperBuildState = {
    isSelfProject: false,
    rebuilding: false,
    pendingRestart: false,
    error: null,
  }
  let sourceRoot: string | null = null
  const updateDeveloper = (patch: Partial<DeveloperBuildState>): void => {
    if (app.isPackaged) return
    developer = { ...developer, ...patch }
    service.setDeveloper(developer)
  }
  updateDeveloper({})
  service.start()

  const current = () => success(shown(service.getState()))

  const rebuildLocal = async () => {
    if (app.isPackaged || sourceRoot === null) {
      return failure(
        'NOT_AVAILABLE',
        'Open the source folder of this development build to rebuild it.',
      )
    }
    if (developer.rebuilding) return current()
    updateDeveloper({ rebuilding: true, error: null })
    try {
      const choice = await context.confirm({
        type: 'warning',
        title: 'PlanetoIDE',
        message: localize('Build this folder and restart the development app with it?'),
        detail: `${sourceRoot}\n\n"npm run build" will run from this folder.`,
        buttons: [localize('Build'), localize('Cancel')],
        defaultId: 1,
        cancelId: 1,
        noLink: true,
      })
      if (choice === 0) {
        await runBuild(sourceRoot)
        updateDeveloper({ pendingRestart: true })
      }
    } catch (error) {
      updateDeveloper({ error: error instanceof Error ? error.message : String(error) })
    } finally {
      updateDeveloper({ rebuilding: false })
    }
    return current()
  }

  return {
    allowlist: UPDATES_INVOKE_ALLOWLIST,
    applyOnQuit: service.applyOnQuit,
    cancelInstall: service.cancelInstall,
    markHealthy: service.markHealthy,
    onWorkspaceOpened: (workspace) => {
      if (app.isPackaged) return
      // Only the folder this app is running from can be rebuilt into it.
      const isOwn = resolve(workspace.root) === resolve(app.getAppPath())
      void isPlanetoSourceFolder(workspace.root).then((isSource) => {
        sourceRoot = isOwn && isSource ? workspace.root : null
        updateDeveloper({ isSelfProject: sourceRoot !== null })
      })
    },
    onWorkspaceClosed: () => {
      sourceRoot = null
      updateDeveloper({ isSelfProject: false })
    },
    validators: {
      [UPDATES_INVOKE.getState]: isEmpty,
      [UPDATES_INVOKE.check]: isEmpty,
      [UPDATES_INVOKE.download]: isEmpty,
      [UPDATES_INVOKE.installNow]: isEmpty,
      [UPDATES_INVOKE.installOnQuit]: isEmpty,
      [UPDATES_INVOKE.remindLater]: isEmpty,
      [UPDATES_INVOKE.setPreferences]: (
        args,
      ): args is [Parameters<typeof service.setPreferences>[0]] =>
        args.length === 1 && isPreferencesPatch(args[0]),
      [UPDATES_INVOKE.dismissWhatsNew]: isEmpty,
      [UPDATES_INVOKE.openReleasePage]: isEmpty,
      [UPDATES_INVOKE.openLogs]: isEmpty,
      [UPDATES_INVOKE.rebuildLocal]: isEmpty,
      [UPDATES_INVOKE.relaunch]: isEmpty,
      [UPDATES_INVOKE.getReleaseHistory]: isEmpty,
    },
    handlers: {
      [UPDATES_INVOKE.getState]: () => {
        ports.interfaceReady()
        return current()
      },
      [UPDATES_INVOKE.check]: async () => {
        await service.check()
        return current()
      },
      // Progress arrives as events; the call does not wait for the whole download.
      [UPDATES_INVOKE.download]: () => {
        void service.download()
        return current()
      },
      [UPDATES_INVOKE.installNow]: () =>
        service.installNow()
          ? current()
          : failure('NOT_AVAILABLE', 'No downloaded update is waiting.'),
      [UPDATES_INVOKE.installOnQuit]: () => {
        service.installOnQuit()
        return current()
      },
      [UPDATES_INVOKE.remindLater]: () => {
        service.remindLater()
        return current()
      },
      [UPDATES_INVOKE.setPreferences]: (patch) => {
        service.setPreferences(patch)
        return current()
      },
      [UPDATES_INVOKE.dismissWhatsNew]: () => {
        service.dismissWhatsNew()
        return current()
      },
      [UPDATES_INVOKE.openReleasePage]: async () => {
        const version = service.getState().release?.version ?? currentVersion
        await shell.openExternal(`${REPOSITORY_URL}/releases/tag/v${encodeURIComponent(version)}`)
        return success()
      },
      [UPDATES_INVOKE.openLogs]: async () => {
        const problem = await shell.openPath(ports.logDirectory)
        return problem === '' ? success() : failure('IO_ERROR', problem)
      },
      [UPDATES_INVOKE.rebuildLocal]: rebuildLocal,
      [UPDATES_INVOKE.getReleaseHistory]: () =>
        success(
          isPolishUi()
            ? translatedHistory(changelog(), bundled('CHANGELOG.pl.md'))
            : releaseHistory(changelog()),
        ),
      [UPDATES_INVOKE.relaunch]: () => {
        if (app.isPackaged || developer.rebuilding) {
          return failure('NOT_AVAILABLE', 'Nothing to restart for.')
        }
        ports.requestRestart()
        return success()
      },
    },
  }
}
