/** The GitHub account of the user, and releasing PlanetoIDE itself with the owner's account. */
import type { OperationResult, Unsubscribe } from './types'

export interface GitHubAccount {
  readonly login: string
  readonly name: string | null
  readonly avatarUrl: string | null
}

export const RELEASE_BUMPS = ['patch', 'minor', 'major'] as const
export type ReleaseBump = (typeof RELEASE_BUMPS)[number]

/** What the account is busy with; only one thing at a time. */
export type AccountJob = 'sign-in' | 'rebuild' | 'checks' | 'publish'

export interface AccountState {
  readonly account: GitHubAccount | null
  /** The account that may release PlanetoIDE. Only for the interface: main checks it again. */
  readonly owner: boolean
  /** The opened folder, when it holds the source of PlanetoIDE. */
  readonly project: { readonly version: string } | null
  readonly job: AccountJob | null
  /** The new build is ready: the app closes in a moment and comes back updated. */
  readonly restarting: boolean
  /** The version sent to GitHub in this session. */
  readonly published: string | null
  readonly error: string | null
}

/** Main counts it the same way: the interface only previews the result. */
export function nextVersion(version: string, bump: ReleaseBump): string | null {
  const match = /^(\d+)\.(\d+)\.(\d+)(-[\w.-]+)?$/.exec(version)
  if (!match) return null
  const [major, minor, patch] = [Number(match[1]), Number(match[2]), Number(match[3])]
  if (bump === 'major') return `${major + 1}.0.0`
  if (bump === 'minor') return `${major}.${minor + 1}.0`
  // 0.3.0-beta.1 is followed by 0.3.0.
  return `${major}.${minor}.${match[4] === undefined ? patch + 1 : patch}`
}

export const ACCOUNT_INVOKE = {
  getState: 'account:get-state',
  signIn: 'account:sign-in',
  cancelSignIn: 'account:cancel-sign-in',
  signOut: 'account:sign-out',
  rebuildAndUpdate: 'account:rebuild-and-update',
  publish: 'account:publish',
  openReleaseProgress: 'account:open-release-progress',
} as const

export const ACCOUNT_EVENT = {
  state: 'account:state',
} as const

export const ACCOUNT_INVOKE_ALLOWLIST = Object.values(ACCOUNT_INVOKE)

type StateResult = { args: []; result: OperationResult<AccountState> }

export interface AccountInvokeMap {
  [ACCOUNT_INVOKE.getState]: StateResult
  [ACCOUNT_INVOKE.signIn]: StateResult
  [ACCOUNT_INVOKE.cancelSignIn]: StateResult
  [ACCOUNT_INVOKE.signOut]: StateResult
  [ACCOUNT_INVOKE.rebuildAndUpdate]: StateResult
  [ACCOUNT_INVOKE.publish]: { args: [bump: ReleaseBump]; result: OperationResult<AccountState> }
  [ACCOUNT_INVOKE.openReleaseProgress]: { args: []; result: OperationResult }
}

export interface AccountEventMap {
  [ACCOUNT_EVENT.state]: { args: [state: AccountState] }
}

export interface PlanetoAccountApi {
  getState(): Promise<OperationResult<AccountState>>
  /** Resolves when the browser sign-in has finished, failed or was cancelled. */
  signIn(): Promise<OperationResult<AccountState>>
  cancelSignIn(): Promise<OperationResult<AccountState>>
  signOut(): Promise<OperationResult<AccountState>>
  /** Builds the opened source folder, installs the result and restarts the app. */
  rebuildAndUpdate(): Promise<OperationResult<AccountState>>
  /** Checks, commits and tags the opened source folder and sends it to GitHub. */
  publish(bump: ReleaseBump): Promise<OperationResult<AccountState>>
  openReleaseProgress(): Promise<OperationResult>
  onStateChange(listener: (state: AccountState) => void): Unsubscribe
}
