import type { OperationResult, Unsubscribe } from './types'

export type UpdatePhase =
  | 'idle'
  | 'checking'
  | 'up-to-date'
  | 'available'
  | 'downloading'
  | 'verifying'
  | 'ready'
  | 'installing'
  | 'error'

export type UpdateChannel = 'stable' | 'beta'

export type UpdateErrorCode =
  | 'offline'
  | 'github-unavailable'
  | 'download-interrupted'
  | 'corrupted'
  | 'signature'
  | 'not-published'
  | 'install-failed'
  | 'unknown'

export interface ReleaseNoteLine {
  readonly kind: 'heading' | 'item' | 'text'
  readonly text: string
}

/** One version of the changelog that ships with the app, so it can be read offline. */
export interface ReleaseHistoryEntry {
  readonly version: string
  readonly date: string | null
  readonly notes: readonly ReleaseNoteLine[]
}

export interface UpdateRelease {
  readonly version: string
  readonly publishedAt: string | null
  /** Size of the full installer; a differential download transfers less. */
  readonly sizeBytes: number | null
  readonly notes: readonly ReleaseNoteLine[]
}

export interface UpdateProgress {
  readonly percent: number
  readonly bytesPerSecond: number
  readonly transferred: number
  readonly total: number
}

export interface UpdatePreferences {
  readonly autoCheck: boolean
  readonly autoDownload: boolean
  readonly installOnQuit: boolean
  readonly channel: UpdateChannel
}

export const DEFAULT_UPDATE_PREFERENCES: UpdatePreferences = {
  autoCheck: true,
  autoDownload: false,
  installOnQuit: true,
  channel: 'stable',
}

export interface UpdateHistoryEntry {
  readonly from: string
  readonly to: string
  readonly at: string
  readonly outcome: 'installed' | 'failed' | 'rolled-back'
}

export interface WhatsNew {
  readonly version: string
  readonly notes: readonly ReleaseNoteLine[]
}

/** Building the app from its own source; exists only when running unpackaged. */
export interface DeveloperBuildState {
  readonly isSelfProject: boolean
  readonly rebuilding: boolean
  readonly pendingRestart: boolean
  readonly error: string | null
}

export interface UpdateState {
  readonly currentVersion: string
  /** `false` when running from source or unpacked: only an installed app can update itself. */
  readonly supported: boolean
  /**
   * `true` on macOS: only an app signed with an Apple certificate can replace itself there, so a new
   * version is announced and downloaded from its release page.
   */
  readonly manual: boolean
  readonly phase: UpdatePhase
  readonly release: UpdateRelease | null
  readonly progress: UpdateProgress | null
  readonly error: {
    readonly code: UpdateErrorCode
    readonly detail: string
    /** What failed, so that "Try again" repeats that and nothing else. */
    readonly during: 'check' | 'download' | 'install'
  } | null
  readonly lastCheckedAt: string | null
  /** The downloaded (or downloading) update will be installed when the app closes. */
  readonly installOnQuit: boolean
  /** "Remind me later": no dot and no toast before this time. */
  readonly remindAt: string | null
  /** Set on the first launch of a new version, until the user dismisses it. */
  readonly whatsNew: WhatsNew | null
  readonly completed: { readonly from: string; readonly to: string } | null
  readonly preferences: UpdatePreferences
  readonly history: readonly UpdateHistoryEntry[]
  readonly developer: DeveloperBuildState | null
}

export const UPDATES_INVOKE = {
  getState: 'updates:get-state',
  check: 'updates:check',
  download: 'updates:download',
  installNow: 'updates:install-now',
  installOnQuit: 'updates:install-on-quit',
  remindLater: 'updates:remind-later',
  setPreferences: 'updates:set-preferences',
  dismissWhatsNew: 'updates:dismiss-whats-new',
  openReleasePage: 'updates:open-release-page',
  openLogs: 'updates:open-logs',
  rebuildLocal: 'updates:rebuild-local',
  relaunch: 'updates:relaunch',
  getReleaseHistory: 'updates:get-release-history',
} as const

export const UPDATES_EVENT = {
  state: 'updates:state',
} as const

export const UPDATES_INVOKE_ALLOWLIST = Object.values(UPDATES_INVOKE)

type StateResult = { args: []; result: OperationResult<UpdateState> }

export interface UpdatesInvokeMap {
  [UPDATES_INVOKE.getState]: StateResult
  [UPDATES_INVOKE.check]: StateResult
  [UPDATES_INVOKE.download]: StateResult
  [UPDATES_INVOKE.installNow]: StateResult
  [UPDATES_INVOKE.installOnQuit]: StateResult
  [UPDATES_INVOKE.remindLater]: StateResult
  [UPDATES_INVOKE.setPreferences]: {
    args: [patch: Partial<UpdatePreferences>]
    result: OperationResult<UpdateState>
  }
  [UPDATES_INVOKE.dismissWhatsNew]: StateResult
  [UPDATES_INVOKE.openReleasePage]: { args: []; result: OperationResult }
  [UPDATES_INVOKE.openLogs]: { args: []; result: OperationResult }
  [UPDATES_INVOKE.rebuildLocal]: StateResult
  [UPDATES_INVOKE.relaunch]: { args: []; result: OperationResult }
  [UPDATES_INVOKE.getReleaseHistory]: {
    args: []
    result: OperationResult<readonly ReleaseHistoryEntry[]>
  }
}

export interface UpdatesEventMap {
  [UPDATES_EVENT.state]: { args: [state: UpdateState] }
}

export interface PlanetoUpdatesApi {
  getState(): Promise<OperationResult<UpdateState>>
  check(): Promise<OperationResult<UpdateState>>
  download(): Promise<OperationResult<UpdateState>>
  installNow(): Promise<OperationResult<UpdateState>>
  installOnQuit(): Promise<OperationResult<UpdateState>>
  remindLater(): Promise<OperationResult<UpdateState>>
  setPreferences(patch: Partial<UpdatePreferences>): Promise<OperationResult<UpdateState>>
  dismissWhatsNew(): Promise<OperationResult<UpdateState>>
  openReleasePage(): Promise<OperationResult>
  openLogs(): Promise<OperationResult>
  rebuildLocal(): Promise<OperationResult<UpdateState>>
  relaunch(): Promise<OperationResult>
  getReleaseHistory(): Promise<OperationResult<readonly ReleaseHistoryEntry[]>>
  onStateChange(listener: (state: UpdateState) => void): Unsubscribe
}
