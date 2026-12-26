/**
 * The update state machine: when to check, what may be offered, downloading, and installing only
 * after the windows have closed. Pure module; the real updater is behind `UpdaterPort`.
 */
import type {
  UpdateHistoryEntry,
  UpdatePreferences,
  UpdateProgress,
  UpdateState,
  WhatsNew,
} from '@shared/updates'
import { HISTORY_LIMIT, type PersistedUpdates, type UpdateStore } from './persistence'
import type { Recovery } from './recovery'
import { classifyUpdateError, compareVersions, releaseNoteLines } from './support'

export const CHECK_INTERVAL_MS = 4 * 60 * 60_000
export const STARTUP_CHECK_DELAY_MS = 8_000
export const REMIND_LATER_MS = 4 * 60 * 60_000

export interface FoundRelease {
  readonly version: string
  readonly releaseDate: string | null
  readonly sizeBytes: number | null
  /** HTML or Markdown. */
  readonly notes: string
}

export interface UpdaterPort {
  /** Only finds new versions; the user downloads and installs them. */
  readonly manual?: boolean
  setPrereleases(allowed: boolean): void
  /** `null` when there is nothing newer. */
  check(): Promise<FoundRelease | null>
  /** Resolves only after the download has passed its integrity and signature checks. */
  download(onProgress: (progress: UpdateProgress) => void): Promise<void>
  install(relaunch: boolean): void
}

export interface UpdateServiceOptions {
  readonly currentVersion: string
  /** `null` when this build cannot update itself. */
  readonly updater: UpdaterPort | null
  readonly store: UpdateStore
  readonly recovery: Recovery
  readonly cacheDirectory: string
  /** The bundled changelog section of a version, for notes that were not downloaded. */
  readonly localNotes: (version: string) => WhatsNew['notes']
  /** `true` when an earlier version has used this profile before it kept `lastRunVersion`. */
  readonly hadEarlierVersion: boolean
  readonly emit: (state: UpdateState) => void
  /** Quits through the normal window closing, so that unsaved files are asked about. */
  readonly requestQuit: () => void
  readonly now?: () => number
}

export function createUpdateService(options: UpdateServiceOptions) {
  const { currentVersion, updater, store, recovery, emit } = options
  const now = options.now ?? Date.now
  const at = () => new Date(now()).toISOString()

  let saved: PersistedUpdates = store.read()
  const save = (patch: Partial<PersistedUpdates>): void => {
    saved = { ...saved, ...patch }
    store.write(saved)
  }

  const record = (entry: Omit<UpdateHistoryEntry, 'at'>): void => {
    save({ history: [{ ...entry, at: at() }, ...saved.history].slice(0, HISTORY_LIMIT) })
  }

  let state: UpdateState = {
    currentVersion,
    supported: updater !== null,
    manual: updater?.manual === true,
    phase: 'idle',
    release: null,
    progress: null,
    error: null,
    lastCheckedAt: saved.lastCheckedAt,
    installOnQuit: saved.preferences.installOnQuit,
    remindAt: null,
    whatsNew: saved.pendingWhatsNew,
    completed: null,
    preferences: saved.preferences,
    history: saved.history,
    developer: null,
  }

  const update = (patch: Partial<UpdateState>): void => {
    state = { ...state, ...patch, preferences: saved.preferences, history: saved.history }
    emit(state)
  }

  /** What happened since the previous launch. */
  const reconcile = (): void => {
    const rolledBack = recovery.takeRolledBack()
    if (rolledBack !== null) {
      record({ from: rolledBack.from, to: rolledBack.to, outcome: 'rolled-back' })
      save({ skippedVersion: rolledBack.to, pendingWhatsNew: null })
    }

    const pending = recovery.pending()
    if (pending !== null && pending.to !== currentVersion) {
      recovery.clear()
      if (pending.from === currentVersion) {
        record({ from: pending.from, to: pending.to, outcome: 'failed' })
        update({
          phase: 'error',
          error: { code: 'install-failed', detail: pending.to, during: 'install' },
        })
      }
    }

    const previous = saved.lastRunVersion ?? pending?.from ?? null
    const isUpgrade =
      previous !== null ? compareVersions(currentVersion, previous) > 0 : options.hadEarlierVersion
    if (isUpgrade) {
      const from = previous ?? '0.1.0'
      record({ from, to: currentVersion, outcome: 'installed' })
      const notes =
        saved.notes?.version === currentVersion && saved.notes.notes.length > 0
          ? saved.notes.notes
          : options.localNotes(currentVersion)
      save({ pendingWhatsNew: { version: currentVersion, notes }, notes: null })
      update({ completed: { from, to: currentVersion }, whatsNew: saved.pendingWhatsNew })
    }
    save({ lastRunVersion: currentVersion })
    update({})
  }

  let checking: Promise<void> | null = null
  let downloading: Promise<void> | null = null
  let relaunchAfterInstall = false
  let installRequested = false
  let startup: ReturnType<typeof setTimeout> | undefined
  let interval: ReturnType<typeof setInterval> | undefined

  const download = (): Promise<void> => {
    if (downloading !== null) return downloading
    const release = state.release
    if (updater === null || updater.manual === true) return Promise.resolve()
    if (release === null || state.phase === 'ready') return Promise.resolve()
    update({ phase: 'downloading', progress: null, error: null })
    let unwanted = false
    downloading = updater
      .download((progress) => {
        // Past 100 % the updater still has to verify what it received.
        update({ phase: progress.percent >= 100 ? 'verifying' : 'downloading', progress })
      })
      .then(() => {
        // The Beta channel was left while its prerelease was on the way.
        unwanted = saved.preferences.channel === 'stable' && release.version.includes('-')
        if (unwanted) {
          update({ phase: 'idle', progress: null, release: null })
          return
        }
        save({ notes: { version: release.version, notes: release.notes } })
        update({ phase: 'ready', progress: null, remindAt: null })
      })
      .catch((error: unknown) => {
        console.error('The update could not be downloaded', error)
        const detail = error instanceof Error ? error.message : String(error)
        update({
          phase: 'error',
          progress: null,
          error: { code: classifyUpdateError(error, 'download'), detail, during: 'download' },
        })
      })
      .finally(() => {
        downloading = null
        if (unwanted) void check()
      })
    return downloading
  }

  const runCheck = async (port: UpdaterPort): Promise<void> => {
    update({ phase: 'checking', error: null })
    const channel = saved.preferences.channel
    try {
      port.setPrereleases(channel === 'beta')
      const found = await port.check()
      // The answer of a channel that has been left in the meantime is asked for again.
      if (saved.preferences.channel !== channel) return runCheck(port)
      save({ lastCheckedAt: at() })
      // Never a downgrade, whatever the feed says.
      if (found === null || compareVersions(found.version, currentVersion) <= 0) {
        update({ phase: 'up-to-date', release: null, lastCheckedAt: saved.lastCheckedAt })
        return
      }
      const release = {
        version: found.version,
        publishedAt: found.releaseDate,
        sizeBytes: found.sizeBytes,
        notes: releaseNoteLines(found.notes),
      }
      const skipped = saved.skippedVersion === found.version
      update({
        phase: 'available',
        release,
        lastCheckedAt: saved.lastCheckedAt,
        installOnQuit: saved.preferences.installOnQuit && !skipped,
      })
      if (saved.preferences.autoDownload && !skipped) void download()
    } catch (error) {
      if (saved.preferences.channel !== channel) return runCheck(port)
      console.error('The update check failed', error)
      save({ lastCheckedAt: at() })
      const detail = error instanceof Error ? error.message : String(error)
      update({
        phase: 'error',
        lastCheckedAt: saved.lastCheckedAt,
        error: { code: classifyUpdateError(error, 'check'), detail, during: 'check' },
      })
    }
  }

  const check = (): Promise<void> => {
    // A download under way or finished is not thrown away by a routine check.
    if (updater === null || downloading !== null) return Promise.resolve()
    if (state.phase === 'ready' || state.phase === 'installing') return Promise.resolve()
    checking ??= runCheck(updater).finally(() => {
      checking = null
    })
    return checking
  }

  const schedule = (): void => {
    clearTimeout(startup)
    clearInterval(interval)
    if (updater === null || !saved.preferences.autoCheck) return
    startup = setTimeout(() => {
      // The report of a failed installation is not replaced before it can be read.
      if (state.error?.code !== 'install-failed') void check()
    }, STARTUP_CHECK_DELAY_MS)
    interval = setInterval(() => void check(), CHECK_INTERVAL_MS)
  }

  return {
    getState: (): UpdateState => state,
    start(): void {
      reconcile()
      schedule()
    },
    stop(): void {
      clearTimeout(startup)
      clearInterval(interval)
    },
    check,
    download,
    setDeveloper(developer: UpdateState['developer']): void {
      update({ developer })
    },
    installNow(): boolean {
      if (state.phase !== 'ready') return false
      installRequested = true
      relaunchAfterInstall = true
      update({ phase: 'installing' })
      options.requestQuit()
      return true
    },
    /** The quit was cancelled, for example to keep unsaved files. */
    cancelInstall(): void {
      installRequested = false
      relaunchAfterInstall = false
      if (state.phase === 'installing') update({ phase: 'ready' })
    },
    installOnQuit(): void {
      update({ installOnQuit: true })
      if (state.phase === 'available') void download()
    },
    remindLater(): void {
      update({ remindAt: new Date(now() + REMIND_LATER_MS).toISOString() })
    },
    setPreferences(patch: Partial<UpdatePreferences>): void {
      const before = saved.preferences
      const preferences = { ...before, ...patch }
      save({ preferences })
      update(patch.installOnQuit === undefined ? {} : { installOnQuit: preferences.installOnQuit })
      if (preferences.autoCheck !== before.autoCheck) schedule()
      if (preferences.channel !== before.channel) {
        if (state.phase !== 'installing' && downloading === null) {
          update({ phase: 'idle', release: null, error: null })
          void check()
        }
      } else if (preferences.autoDownload && state.phase === 'available') void download()
    },
    dismissWhatsNew(): void {
      save({ pendingWhatsNew: null })
      update({ whatsNew: null })
    },
    /** The new version has started properly: no rollback is needed any more. */
    markHealthy(): void {
      recovery.clear()
    },
    /** For the `quit` event: every window is closed, so the files may be replaced. */
    applyOnQuit(): void {
      const release = state.release
      const ready = state.phase === 'ready' || state.phase === 'installing'
      if (updater === null || release === null || !ready) return
      if (!installRequested && !state.installOnQuit) return
      try {
        if (!recovery.prepare(currentVersion, release.version, options.cacheDirectory)) {
          console.warn('No installer of the running version was found; rollback is not possible')
        }
      } catch (error) {
        console.error('The recovery copy could not be made', error)
      }
      updater.install(relaunchAfterInstall)
    },
  }
}

export type UpdateService = ReturnType<typeof createUpdateService>
