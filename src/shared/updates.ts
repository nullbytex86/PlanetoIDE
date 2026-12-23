import type { OperationResult, Unsubscribe } from './types'

export type UpdateNotificationKind = 'local-update' | 'github-release' | 'info'

export interface UpdateNotification {
  readonly id: string
  readonly kind: UpdateNotificationKind
  readonly title: string
  readonly version: string
  readonly summary: string
  readonly changelog: readonly string[]
  readonly createdAt: string
  readonly read: boolean
  readonly requiresRestart: boolean
  readonly releaseUrl?: string
}

export interface UpdateState {
  readonly currentVersion: string
  readonly isSelfProject: boolean
  /** `false` in the portable build, whose files are thrown away on exit. */
  readonly selfUpdateSupported: boolean
  readonly githubRepo: string
  readonly checking: boolean
  readonly rebuilding: boolean
  readonly pendingRestart: boolean
  readonly lastCheckedAt: string | null
  readonly error: string | null
  readonly notifications: readonly UpdateNotification[]
}

export const UPDATES_INVOKE = {
  getState: 'updates:get-state',
  check: 'updates:check',
  rebuildLocal: 'updates:rebuild-local',
  relaunch: 'updates:relaunch',
  setRepo: 'updates:set-repo',
  markAllRead: 'updates:mark-all-read',
  openRelease: 'updates:open-release',
} as const

export const UPDATES_EVENT = {
  state: 'updates:state',
} as const

export const UPDATES_INVOKE_ALLOWLIST = [
  UPDATES_INVOKE.getState,
  UPDATES_INVOKE.check,
  UPDATES_INVOKE.rebuildLocal,
  UPDATES_INVOKE.relaunch,
  UPDATES_INVOKE.setRepo,
  UPDATES_INVOKE.markAllRead,
  UPDATES_INVOKE.openRelease,
] as const

export interface UpdatesInvokeMap {
  [UPDATES_INVOKE.getState]: { args: []; result: OperationResult<UpdateState> }
  [UPDATES_INVOKE.check]: { args: []; result: OperationResult<UpdateState> }
  [UPDATES_INVOKE.rebuildLocal]: { args: []; result: OperationResult<UpdateState> }
  [UPDATES_INVOKE.relaunch]: { args: []; result: OperationResult }
  [UPDATES_INVOKE.setRepo]: { args: [repo: string]; result: OperationResult<UpdateState> }
  [UPDATES_INVOKE.markAllRead]: { args: []; result: OperationResult<UpdateState> }
  [UPDATES_INVOKE.openRelease]: { args: [url: string]; result: OperationResult }
}

export interface UpdatesEventMap {
  [UPDATES_EVENT.state]: { args: [state: UpdateState] }
}

export interface PlanetoUpdatesApi {
  getState(): Promise<OperationResult<UpdateState>>
  check(): Promise<OperationResult<UpdateState>>
  rebuildLocal(): Promise<OperationResult<UpdateState>>
  relaunch(): Promise<OperationResult>
  setRepo(repo: string): Promise<OperationResult<UpdateState>>
  markAllRead(): Promise<OperationResult<UpdateState>>
  openRelease(url: string): Promise<OperationResult>
  onStateChange(listener: (state: UpdateState) => void): Unsubscribe
}
