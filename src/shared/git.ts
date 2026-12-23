/**
 * Git source control contract v1.2 (PHASE 4). FROZEN: change only through a CONTRACT CHANGE REQUEST.
 *
 * The opened repository is untrusted. Main runs Git only for a repository whose local
 * configuration cannot start programs, or after the user trusted it in a native dialog. There are
 * no remote operations. Names, messages and contents are untrusted text.
 */
import type { GitStatus, OperationResult, Unsubscribe, WorkspacePath } from './types'

export const GIT_LIMITS = {
  /** Changes in one status; more set `isTruncated`. */
  changes: 5000,
  /** Paths in one stage, unstage or discard request. */
  paths: 5000,
  /** UTF-16 units. */
  messageChars: 20_000,
  branchNameChars: 200,
  branches: 1000,
  logEntries: 200,
} as const

export type GitUnavailableReason =
  /** Git is not installed, or too old. */
  | 'git-missing'
  /** The open folder has no `.git` of its own; parent folders are never searched. */
  | 'no-repository'
  /** Linked worktree, submodule, bare repository, redirected work tree or foreign owner. */
  | 'unsupported'

/** An operation that was started outside the IDE and must be finished there. */
export type GitPendingOperation = 'merge' | 'rebase' | 'cherry-pick' | 'revert' | 'bisect'

export type GitRepositoryState =
  | {
      readonly state: 'unavailable'
      readonly reason: GitUnavailableReason
      /** UI text. */
      readonly message: string
    }
  /** Git was not run. Every other operation answers `PERMISSION_DENIED` until `trust`. */
  | {
      readonly state: 'untrusted'
      /** Names of the settings that could start programs, e.g. `filter.x.clean`. Never values. */
      readonly settings: readonly string[]
    }
  | {
      readonly state: 'ready'
      readonly status: GitStatus
      /** `null` before the first commit. */
      readonly headCommit: string | null
      readonly pendingOperation: GitPendingOperation | null
      readonly isTruncated: boolean
      /** Changes whose names the IDE cannot address; commit them with another tool. */
      readonly omittedChanges: number
    }

/** Both sides are LF text without a BOM. `null`: the file does not exist on that side. */
export interface GitDiff {
  readonly path: WorkspacePath
  /** Path of `original`; differs from `path` for a rename. */
  readonly originalPath: WorkspacePath
  readonly original: string | null
  readonly modified: string | null
}

export interface GitBranch {
  readonly name: string
  readonly isCurrent: boolean
  /** Short upstream name, e.g. `origin/main`; `null` when there is none. */
  readonly upstream: string | null
}

export interface GitCommit {
  /** Full hash. */
  readonly id: string
  readonly shortId: string
  readonly subject: string
  readonly authorName: string
  /** Epoch milliseconds. */
  readonly authoredAt: number
}

/** The repository may have changed: call `getState` again. Sent also after the IDE's own actions. */
export interface GitChangedEvent {
  readonly workspaceId: string
}

export interface PlanetoGitApi {
  getState(workspaceId: string): Promise<OperationResult<GitRepositoryState>>
  /**
   * Native question in main; `CANCELLED` if declined. Trust lasts until the folder is closed or the
   * local configuration changes.
   */
  trust(workspaceId: string): Promise<OperationResult>
  /**
   * `isStaged`: HEAD against the index. Otherwise: index against the file on disk.
   * Binary: `UNSUPPORTED_CONTENT`; over `WORKSPACE_LIMITS.fileBytes`: `TOO_LARGE`.
   */
  getDiff(
    workspaceId: string,
    path: WorkspacePath,
    isStaged: boolean,
  ): Promise<OperationResult<GitDiff>>
  /** Paths are exact files, never patterns. For a rename pass both paths. */
  stage(workspaceId: string, paths: readonly WorkspacePath[]): Promise<OperationResult>
  unstage(workspaceId: string, paths: readonly WorkspacePath[]): Promise<OperationResult>
  /**
   * Main asks first (`CANCELLED` if declined). Tracked files return to their index version;
   * untracked files go to the Recycle Bin.
   */
  discard(workspaceId: string, paths: readonly WorkspacePath[]): Promise<OperationResult>
  /** Commits the index. Repository hooks do not run and the commit is not signed. */
  commit(workspaceId: string, message: string): Promise<OperationResult<GitCommit>>
  /** Local branches. */
  listBranches(workspaceId: string): Promise<OperationResult<readonly GitBranch[]>>
  /** Creates a branch at HEAD and switches to it. */
  createBranch(workspaceId: string, name: string): Promise<OperationResult>
  /** Never overwrites local changes; Git refuses instead. Ask about unsaved editors first. */
  switchBranch(workspaceId: string, name: string): Promise<OperationResult>
  /** Newest first, from HEAD. `limit`: 1 to `GIT_LIMITS.logEntries`. */
  getLog(workspaceId: string, limit: number): Promise<OperationResult<readonly GitCommit[]>>
  onChanged(listener: (event: GitChangedEvent) => void): Unsubscribe
}

export const GIT_INVOKE = {
  getState: 'git:get-state',
  trust: 'git:trust',
  getDiff: 'git:get-diff',
  stage: 'git:stage',
  unstage: 'git:unstage',
  discard: 'git:discard',
  commit: 'git:commit',
  listBranches: 'git:list-branches',
  createBranch: 'git:create-branch',
  switchBranch: 'git:switch-branch',
  getLog: 'git:get-log',
} as const

export const GIT_EVENT = {
  changed: 'git:changed',
} as const

export interface GitInvokeMap {
  [GIT_INVOKE.getState]: {
    args: [workspaceId: string]
    result: OperationResult<GitRepositoryState>
  }
  [GIT_INVOKE.trust]: { args: [workspaceId: string]; result: OperationResult }
  [GIT_INVOKE.getDiff]: {
    args: [workspaceId: string, path: WorkspacePath, isStaged: boolean]
    result: OperationResult<GitDiff>
  }
  [GIT_INVOKE.stage]: {
    args: [workspaceId: string, paths: readonly WorkspacePath[]]
    result: OperationResult
  }
  [GIT_INVOKE.unstage]: {
    args: [workspaceId: string, paths: readonly WorkspacePath[]]
    result: OperationResult
  }
  [GIT_INVOKE.discard]: {
    args: [workspaceId: string, paths: readonly WorkspacePath[]]
    result: OperationResult
  }
  [GIT_INVOKE.commit]: {
    args: [workspaceId: string, message: string]
    result: OperationResult<GitCommit>
  }
  [GIT_INVOKE.listBranches]: {
    args: [workspaceId: string]
    result: OperationResult<readonly GitBranch[]>
  }
  [GIT_INVOKE.createBranch]: { args: [workspaceId: string, name: string]; result: OperationResult }
  [GIT_INVOKE.switchBranch]: { args: [workspaceId: string, name: string]; result: OperationResult }
  [GIT_INVOKE.getLog]: {
    args: [workspaceId: string, limit: number]
    result: OperationResult<readonly GitCommit[]>
  }
}

export interface GitEventMap {
  [GIT_EVENT.changed]: { args: [event: GitChangedEvent] }
}

export const GIT_INVOKE_ALLOWLIST: readonly (keyof GitInvokeMap)[] = [
  GIT_INVOKE.getState,
  GIT_INVOKE.trust,
  GIT_INVOKE.getDiff,
  GIT_INVOKE.stage,
  GIT_INVOKE.unstage,
  GIT_INVOKE.discard,
  GIT_INVOKE.commit,
  GIT_INVOKE.listBranches,
  GIT_INVOKE.createBranch,
  GIT_INVOKE.switchBranch,
  GIT_INVOKE.getLog,
]

export const GIT_EVENT_ALLOWLIST: readonly (keyof GitEventMap)[] = [GIT_EVENT.changed]

/**
 * Why `name` cannot name a branch, as UI text; `null` when it can. The rules of
 * `git check-ref-format --branch`; a leading `-` would also be read as an option.
 */
export function branchNameProblem(name: string): string | null {
  if (name === '') return 'Enter a branch name.'
  if (name.length > GIT_LIMITS.branchNameChars) return 'The branch name is too long.'
  if (Array.from(name).some((char) => char <= ' ' || char === '\u007f')) {
    return 'A branch name cannot contain spaces or control characters.'
  }
  if (/[~^:?*[\\]/.test(name) || name.includes('..') || name.includes('@{')) {
    return 'A branch name cannot contain ~ ^ : ? * [ \\ .. or @{'
  }
  const isValid =
    name !== '@' &&
    name !== 'HEAD' &&
    !name.startsWith('-') &&
    !name.endsWith('.') &&
    name
      .split('/')
      .every(
        (part) => part !== '' && !part.startsWith('.') && !part.toLowerCase().endsWith('.lock'),
      )
  return isValid ? null : 'This is not a valid branch name.'
}
