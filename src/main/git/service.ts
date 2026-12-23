/**
 * The Git operations of the open folder. Pure module (no electron): dialogs, the Recycle Bin and
 * events come from the `ToolContext`. Every operation runs the preflight again; the ones that change
 * the repository do so inside the workspace's mutation queue.
 */
import { watch, type FSWatcher } from 'node:fs'
import { lstat, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import {
  branchNameProblem,
  GIT_EVENT,
  GIT_LIMITS,
  type GitBranch,
  type GitCommit,
  type GitDiff,
  type GitEventMap,
  type GitPendingOperation,
  type GitRepositoryState,
} from '@shared/git'
import type { OperationResult, WorkspacePath } from '@shared/types'
import { isWorkspacePath, WORKSPACE_LIMITS } from '@shared/workspace-protocol'
import { failure, success } from '../core/ipc-guard'
import { createSerialQueue, type SerialQueue } from '../core/serial-queue'
import type { ToolContext, ToolWorkspace } from '../core/tool-domain'
import { readTextFile } from '../workspace/file-service'
import { errorCode, fsFailure } from '../workspace/fs-errors'
import { isInsideOrEqual } from '../workspace/path-guard'
import { decodeText } from '../workspace/text-codec'
import { GitFailure, type GitOutput } from './exec'
import { changesOf, parseBranches, parseLog, parseStatus, type ParsedStatus } from './parse'
import { preflight, unsupportedMessage, type Preflight, type Repository } from './preflight'
import { localize } from '../core/localize'

export interface GitServiceOptions {
  /** Inherited environment; `process.env` by default. For tests. */
  readonly env?: NodeJS.ProcessEnv
  /** Added after the hardening variables. For tests. */
  readonly extraEnv?: NodeJS.ProcessEnv
  readonly refreshDelayMs?: number
}

const EMPTY_DIRECTORY = 'git-empty'
const REFRESH_DELAY_MS = 300
const WATCHED_FILES = new Set(['HEAD', 'index', 'config', 'config.worktree'])
const PATHSPEC_STDIN = ['--pathspec-from-file=-', '--pathspec-file-nul']
const LOG_FORMAT = '--format=%H%x00%h%x00%an%x00%at%x00%s'

interface Session {
  readonly workspace: ToolWorkspace
  /** Stops the commands that only read; the ones that write are left to finish. */
  readonly reads: AbortController
  readonly statusQueue: SerialQueue
  trusted: string | null
  watcher: FSWatcher | null
  timer: ReturnType<typeof setTimeout> | null
}

type Failure = Extract<OperationResult, { ok: false }>

const stale = () => failure('STALE_WORKSPACE', 'The folder is no longer open.')
const untrusted = () =>
  failure('PERMISSION_DENIED', 'This repository has to be trusted before Git is run in it.')
const changedMeanwhile = () =>
  failure('NOT_FOUND', 'The changes are not there any more. Refresh and try again.')

/** A fixed text for a failed command; stderr is only matched, never shown. */
function commandFailure(output: GitOutput, fallback: string): Failure {
  if (/dubious ownership/i.test(output.stderr)) {
    return failure('NOT_AVAILABLE', 'Git refuses this repository because another user owns it.')
  }
  if (/\.lock['"]?: File exists/i.test(output.stderr)) {
    return failure(
      'IO_ERROR',
      'The repository is locked by another Git process. Try again when it has finished.',
    )
  }
  return failure('IO_ERROR', fallback)
}

function thrownFailure(error: unknown): Failure {
  if (!(error instanceof GitFailure)) return fsFailure(error)
  if (error.reason === 'aborted') return stale()
  if (error.reason === 'timeout') return failure('IO_ERROR', 'Git took too long and was stopped.')
  if (error.reason === 'overflow') {
    return failure('TOO_LARGE', 'Git returned more data than PlanetoIDE can handle.')
  }
  return failure('IO_ERROR', 'Git could not be started.')
}

/** The paths as `--pathspec-file-nul` input. With `--literal-pathspecs` they are never patterns. */
const pathInput = (paths: readonly string[]): string => paths.map((path) => `${path}\0`).join('')

async function pendingOperation(root: string): Promise<GitPendingOperation | null> {
  const markers: readonly (readonly [string, GitPendingOperation])[] = [
    ['rebase-merge', 'rebase'],
    ['rebase-apply', 'rebase'],
    ['MERGE_HEAD', 'merge'],
    ['CHERRY_PICK_HEAD', 'cherry-pick'],
    ['REVERT_HEAD', 'revert'],
    ['BISECT_LOG', 'bisect'],
  ]
  for (const [name, operation] of markers) {
    const found = await lstat(join(root, '.git', name)).then(
      () => true,
      () => false,
    )
    if (found) return operation
  }
  return null
}

/**
 * `git restore` deletes whatever stands in the way of a file: a folder with untracked files at its
 * path, a file where its folder was. It would also write through a junction.
 */
async function isSafeToRestore(root: string, path: string): Promise<boolean> {
  const segments = path.split('/')
  let current = root
  for (const [index, segment] of segments.entries()) {
    current = join(current, segment)
    try {
      const stats = await lstat(current)
      const isLeaf = index === segments.length - 1
      if (isLeaf ? stats.isDirectory() : !stats.isDirectory()) return false
    } catch (error) {
      return errorCode(error) === 'ENOENT'
    }
  }
  return true
}

/** A link or junction anywhere inside `directory`; links are not followed. */
async function containsLink(directory: string): Promise<boolean> {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) return true
    if (entry.isDirectory() && (await containsLink(join(directory, entry.name)))) return true
  }
  return false
}

/**
 * Git follows a junction when it writes or deletes these paths, and so would leave the folder. A
 * folder that stands where a file is to be is removed with its content, so it is searched too.
 */
async function crossesLink(root: string, paths: readonly string[]): Promise<boolean> {
  const realDirectories = new Set<string>()
  for (const path of paths) {
    // A name that could not be decoded cannot be checked.
    if (path.includes('\uFFFD')) return true
    const segments = path.split('/')
    let current = root
    for (const [index, segment] of segments.entries()) {
      current = join(current, segment)
      if (realDirectories.has(current)) continue
      try {
        const stats = await lstat(current)
        if (stats.isSymbolicLink()) return true
        if (!stats.isDirectory()) break
        if (index === segments.length - 1) {
          if (await containsLink(current)) return true
        } else {
          realDirectories.add(current)
        }
      } catch (error) {
        if (errorCode(error) === 'ENOENT') break
        return true
      }
    }
  }
  return false
}

export function createGitService(
  context: ToolContext<GitEventMap>,
  options: GitServiceOptions = {},
) {
  let session: Session | null = null

  const sessionFor = (workspaceId: string): Session | null => {
    const workspace = context.getWorkspace(workspaceId)
    if (workspace === null) return null
    if (session?.workspace !== workspace) {
      close()
      session = {
        workspace,
        reads: new AbortController(),
        statusQueue: createSerialQueue(),
        trusted: null,
        watcher: null,
        timer: null,
      }
    }
    return session
  }

  const isOpen = (current: Session): boolean =>
    session === current && context.getWorkspace(current.workspace.id) === current.workspace

  // --- Change notifications ---------------------------------------------------

  const scheduleChanged = (current: Session): void => {
    if (!isOpen(current)) return
    if (current.timer !== null) clearTimeout(current.timer)
    current.timer = setTimeout(() => {
      current.timer = null
      if (isOpen(current)) {
        context.emit(GIT_EVENT.changed, { workspaceId: current.workspace.id })
      }
    }, options.refreshDelayMs ?? REFRESH_DELAY_MS)
  }

  /** Commits, staging and switching made outside the IDE. */
  const startWatching = (current: Session): void => {
    if (current.watcher !== null || !isOpen(current)) return
    const forget = (): void => {
      current.watcher?.close()
      current.watcher = null
    }
    try {
      current.watcher = watch(join(current.workspace.root, '.git'), (_event, filename) => {
        if (filename === null || WATCHED_FILES.has(filename)) scheduleChanged(current)
      })
      current.watcher.on('error', forget)
    } catch {
      // Without a watcher, the workspace watcher and the IDE's own actions still refresh.
    }
  }

  function close(): void {
    if (session === null) return
    session.reads.abort()
    session.watcher?.close()
    if (session.timer !== null) clearTimeout(session.timer)
    session = null
  }

  // --- Preflight ----------------------------------------------------------------

  const check = (current: Session): Promise<Preflight> =>
    preflight({
      root: current.workspace.root,
      emptyDirectory: join(current.workspace.guard.protectedDirectory, EMPTY_DIRECTORY),
      trusted: current.trusted,
      env: options.env,
      extraEnv: options.extraEnv,
      signal: current.reads.signal,
    })

  const inRepository = async <T>(
    current: Session,
    operation: (repository: Repository) => Promise<OperationResult<T>>,
  ): Promise<OperationResult<T>> => {
    try {
      if (!isOpen(current)) return stale()
      const result = await check(current)
      if (!isOpen(current)) return stale()
      if (result.kind === 'untrusted') return untrusted()
      if (result.kind === 'unavailable') return failure('NOT_AVAILABLE', result.message)
      return await operation(result.repository)
    } catch (error) {
      return thrownFailure(error)
    }
  }

  const reading = <T>(
    workspaceId: string,
    operation: (repository: Repository, current: Session) => Promise<OperationResult<T>>,
  ): Promise<OperationResult<T>> => {
    const current = sessionFor(workspaceId)
    if (current === null) return Promise.resolve(stale())
    return inRepository(current, (repository) => operation(repository, current))
  }

  const mutating = <T>(
    workspaceId: string,
    operation: (repository: Repository, current: Session) => Promise<OperationResult<T>>,
  ): Promise<OperationResult<T>> => {
    const current = sessionFor(workspaceId)
    if (current === null) return Promise.resolve(stale())
    return current.workspace.mutate(() =>
      inRepository(current, async (repository) => {
        try {
          return await operation(repository, current)
        } finally {
          scheduleChanged(current)
        }
      }),
    )
  }

  // --- Status -------------------------------------------------------------------

  const status = async (
    repository: Repository,
    current: Session,
  ): Promise<OperationResult<ParsedStatus>> => {
    const output = await repository.run(
      [
        'status',
        '--porcelain=v2',
        '--branch',
        '-z',
        '--untracked-files=all',
        '--ignore-submodules=all',
      ],
      { signal: current.reads.signal },
    )
    if (output.code !== 0) return commandFailure(output, 'The status could not be read.')
    return success(parseStatus(output.stdout.toString('utf8')))
  }

  const addressable = (current: Session) => (path: string) =>
    isWorkspacePath(path) &&
    !isInsideOrEqual(
      join(current.workspace.root, ...path.split('/')),
      current.workspace.guard.protectedDirectory,
    )

  const readState = async (current: Session): Promise<OperationResult<GitRepositoryState>> => {
    try {
      if (!isOpen(current)) return stale()
      const result = await check(current)
      if (!isOpen(current)) return stale()
      if (result.kind === 'unavailable') {
        const { reason, message } = result
        return success({ state: 'unavailable', reason, message: localize(message) })
      }
      if (result.kind === 'untrusted') {
        // Watched so that a corrected configuration is noticed; watching runs nothing.
        startWatching(current)
        return success({ state: 'untrusted', settings: result.settings })
      }
      startWatching(current)
      const parsed = await status(result.repository, current)
      if (!parsed.ok) {
        // Foreign owner, or a `.git` that Git does not accept as a repository.
        return parsed.error.code === 'STALE_WORKSPACE'
          ? parsed
          : success({
              state: 'unavailable',
              reason: 'unsupported',
              message:
                parsed.error.code === 'NOT_AVAILABLE'
                  ? parsed.error.message
                  : localize(unsupportedMessage),
            })
      }
      const { headCommit, branch, ahead, behind, entries } = parsed.value
      const { changes, omitted } = changesOf(entries, addressable(current))
      const pending = await pendingOperation(current.workspace.root)
      if (!isOpen(current)) return stale()
      return success({
        state: 'ready',
        status: { branch, ahead, behind, changes: changes.slice(0, GIT_LIMITS.changes) },
        headCommit,
        pendingOperation: pending,
        isTruncated: changes.length > GIT_LIMITS.changes,
        omittedChanges: omitted,
      })
    } catch (error) {
      return thrownFailure(error)
    }
  }

  // --- Diff ---------------------------------------------------------------------

  /** LF text of a blob. The repository decides its size, so it is asked for first. */
  const blob = async (
    repository: Repository,
    current: Session,
    id: string | null,
  ): Promise<OperationResult<string | null>> => {
    if (id === null) return success(null)
    if (!/^[0-9a-f]{40,64}$/.test(id)) return failure('IO_ERROR', 'The file could not be read.')
    const signal = current.reads.signal
    const size = await repository.run(['cat-file', '-s', id], { signal })
    if (size.code !== 0) return commandFailure(size, 'The file could not be read from Git.')
    if (Number(size.stdout.toString('utf8')) > WORKSPACE_LIMITS.fileBytes) {
      return failure('TOO_LARGE', 'The file is larger than 5 MB.')
    }
    const content = await repository.run(['cat-file', 'blob', id], {
      signal,
      maxBytes: WORKSPACE_LIMITS.fileBytes,
    })
    if (content.code !== 0) return commandFailure(content, 'The file could not be read from Git.')
    const decoded = decodeText(content.stdout)
    return decoded === null
      ? failure('UNSUPPORTED_CONTENT', 'The file is binary or is not valid UTF-8 text.')
      : success(decoded.content)
  }

  const diskText = async (
    current: Session,
    path: WorkspacePath,
  ): Promise<OperationResult<string | null>> => {
    try {
      const file = await readTextFile(current.workspace.guard, path)
      return file.ok ? success(file.value.content) : file
    } catch (error) {
      return errorCode(error) === 'ENOENT' ? success(null) : fsFailure(error)
    }
  }

  const diffOf = async (
    repository: Repository,
    current: Session,
    path: WorkspacePath,
    isStaged: boolean,
  ): Promise<OperationResult<GitDiff>> => {
    const parsed = await status(repository, current)
    if (!parsed.ok) return parsed
    const entry = parsed.value.entries.find(
      (candidate) => candidate.path === path && (isStaged ? candidate.index : candidate.worktree),
    )
    if (!entry || !addressable(current)(path)) return changedMeanwhile()

    let originalPath = path
    let original: OperationResult<string | null>
    let modified: OperationResult<string | null>
    if (isStaged) {
      if (entry.index === 'renamed' && entry.originalPath !== null) {
        if (!addressable(current)(entry.originalPath)) return changedMeanwhile()
        originalPath = entry.originalPath
      }
      original = await blob(repository, current, entry.index === 'added' ? null : entry.headOid)
      modified = await blob(repository, current, entry.index === 'deleted' ? null : entry.indexOid)
    } else {
      const base = entry.worktree === 'conflicted' ? entry.headOid : entry.indexOid
      original = await blob(repository, current, entry.worktree === 'untracked' ? null : base)
      modified = entry.worktree === 'deleted' ? success(null) : await diskText(current, entry.path)
    }
    if (!original.ok) return original
    if (!modified.ok) return modified
    return success({ path, originalPath, original: original.value, modified: modified.value })
  }

  // --- Changes ------------------------------------------------------------------

  const run = async (
    repository: Repository,
    args: readonly string[],
    fallback: string,
    input?: string,
  ): Promise<OperationResult> => {
    const output = await repository.run(args, { input })
    return output.code === 0 ? success() : commandFailure(output, fallback)
  }

  const hasHead = async (repository: Repository): Promise<boolean> =>
    (await repository.run(['rev-parse', '--verify', '-q', 'HEAD'])).code === 0

  const stage = (workspaceId: string, paths: readonly WorkspacePath[]): Promise<OperationResult> =>
    mutating(workspaceId, async (repository, current) => {
      const parsed = await status(repository, current)
      if (!parsed.ok) return parsed
      const unstaged = new Set<string>()
      const known = new Set<string>()
      for (const entry of parsed.value.entries) {
        known.add(entry.path)
        if (entry.originalPath !== null) known.add(entry.originalPath)
        if (entry.worktree) unstaged.add(entry.path)
      }
      if (!paths.every((path) => known.has(path))) return changedMeanwhile()
      // Paths that are already fully staged match nothing for `add` and are left alone.
      const selected = [...new Set(paths)].filter((path) => unstaged.has(path))
      // `add` of a submodule runs `status` inside it, with the submodule's own configuration.
      if (
        parsed.value.entries.some((entry) => entry.isSubmodule && selected.includes(entry.path))
      ) {
        return failure('NOT_AVAILABLE', 'Submodules have to be staged from a terminal.')
      }
      if (selected.length === 0) return success()
      return run(
        repository,
        ['add', '-A', ...PATHSPEC_STDIN],
        'The changes could not be staged.',
        pathInput(selected),
      )
    })

  const unstage = (
    workspaceId: string,
    paths: readonly WorkspacePath[],
  ): Promise<OperationResult> =>
    mutating(workspaceId, async (repository, current) => {
      const parsed = await status(repository, current)
      if (!parsed.ok) return parsed
      const staged = new Set<string>()
      for (const entry of parsed.value.entries) {
        if (!entry.index) continue
        staged.add(entry.path)
        if (entry.originalPath !== null) staged.add(entry.originalPath)
      }
      if (!paths.every((path) => staged.has(path))) return changedMeanwhile()
      const args = (await hasHead(repository))
        ? ['restore', '--staged']
        : // `-f`: the file on disk may differ from the index; only the index entry is removed.
          ['rm', '--cached', '-f', '-q']
      return run(
        repository,
        [...args, ...PATHSPEC_STDIN],
        'The changes could not be unstaged.',
        pathInput([...new Set(paths)]),
      )
    })

  /** The unstaged changes to drop, split by how they are dropped. */
  const discardPlan = async (
    repository: Repository,
    current: Session,
    paths: readonly WorkspacePath[],
  ): Promise<OperationResult<{ restore: WorkspacePath[]; trash: WorkspacePath[] }>> => {
    const parsed = await status(repository, current)
    if (!parsed.ok) return parsed
    const restore: WorkspacePath[] = []
    const trash: WorkspacePath[] = []
    for (const path of new Set(paths)) {
      const entry = parsed.value.entries.find(
        (candidate) => candidate.path === path && candidate.worktree !== null,
      )
      if (!entry || !addressable(current)(path)) return changedMeanwhile()
      if (entry.worktree === 'conflicted' || entry.isIntentToAdd) {
        return failure('NOT_AVAILABLE', 'Conflicts and intended additions: use a terminal.')
      }
      if (entry.worktree === 'untracked') trash.push(path)
      else if (await isSafeToRestore(current.workspace.root, path)) restore.push(path)
      else {
        return failure(
          'NOT_AVAILABLE',
          'A file or folder is in the way of a discarded file. Resolve it in the explorer first.',
        )
      }
    }
    return success({ restore, trash })
  }

  const discard = async (
    workspaceId: string,
    paths: readonly WorkspacePath[],
  ): Promise<OperationResult> => {
    const planned = await reading(workspaceId, (repository, current) =>
      discardPlan(repository, current, paths),
    )
    if (!planned.ok) return planned
    const { restore, trash } = planned.value
    const names = [...restore, ...trash]
    const count = names.length
    const answer = await context.confirm({
      type: 'warning',
      title: 'PlanetoIDE',
      message: localize(`Discard changes in ${count} ${count === 1 ? 'file' : 'files'}?`),
      detail: [
        ...names.slice(0, 10),
        ...(count > 10 ? [localize(`and ${count - 10} more`)] : []),
        '',
        ...(restore.length > 0 ? [localize('Changes in tracked files cannot be recovered.')] : []),
        ...(trash.length > 0 ? [localize('Untracked files are moved to the Recycle Bin.')] : []),
      ].join('\n'),
      buttons: [localize('Discard Changes'), localize('Cancel')],
      defaultId: 1,
      cancelId: 1,
      noLink: true,
    })
    if (answer === null) return failure('NOT_AVAILABLE', 'Another dialog is already open.')
    if (answer !== 0) return failure('CANCELLED', 'Nothing was discarded.')

    return mutating(workspaceId, async (repository, current) => {
      // Checked again: the disk may have changed while the question was on screen.
      const checked = await discardPlan(repository, current, paths)
      if (!checked.ok) return checked
      const now = checked.value
      // A file must not be handled differently from what the question said.
      if (
        now.restore.join('\0') !== restore.join('\0') ||
        now.trash.join('\0') !== trash.join('\0')
      )
        return changedMeanwhile()
      if (restore.length > 0) {
        const restored = await run(
          repository,
          ['restore', '--worktree', ...PATHSPEC_STDIN],
          'The changes could not be discarded.',
          pathInput(restore),
        )
        if (!restored.ok) return restored
      }
      for (const path of trash) {
        const trashed = await context.trash(current.workspace, path)
        if (!trashed.ok) return trashed
      }
      return success()
    })
  }

  const readLog = async (
    repository: Repository,
    limit: number,
    signal?: AbortSignal,
  ): Promise<OperationResult<readonly GitCommit[]>> => {
    const output = await repository.run(
      ['log', '--no-show-signature', '-z', LOG_FORMAT, '-n', String(limit), 'HEAD', '--'],
      { signal },
    )
    if (output.code !== 0) return commandFailure(output, 'The history could not be read.')
    return success(parseLog(output.stdout.toString('utf8')))
  }

  const commit = (workspaceId: string, message: string): Promise<OperationResult<GitCommit>> =>
    mutating(workspaceId, async (repository, current) => {
      const parsed = await status(repository, current)
      if (!parsed.ok) return parsed
      const { entries } = parsed.value
      if (
        (await pendingOperation(current.workspace.root)) !== null ||
        entries.some((entry) => entry.worktree === 'conflicted')
      ) {
        return failure('NOT_AVAILABLE', 'Finish the pending operation in a terminal first.')
      }
      if (!entries.some((entry) => entry.index)) {
        return failure('NOT_AVAILABLE', 'Nothing is staged.')
      }
      for (const key of ['user.name', 'user.email']) {
        const value = await repository.run(['config', '--get', key])
        if (value.code !== 0 || value.stdout.toString('utf8').trim() === '') {
          return failure(
            'NOT_AVAILABLE',
            'Git does not know who you are. In a terminal run: git config --global user.name "Your Name" and git config --global user.email "you@example.com".',
          )
        }
      }
      // The folder may have been closed while the checks ran.
      if (!isOpen(current)) return stale()
      const committed = await run(
        repository,
        ['commit', '--no-verify', '--no-gpg-sign', '--cleanup=whitespace', '-F', '-'],
        'Git could not create the commit.',
        message,
      )
      if (!committed.ok) return committed
      const log = await readLog(repository, 1)
      if (!log.ok) return log
      const [created] = log.value
      return created
        ? success(created)
        : failure('IO_ERROR', 'The commit was created but could not be read.')
    })

  const readBranches = async (
    repository: Repository,
    signal?: AbortSignal,
  ): Promise<OperationResult<readonly GitBranch[]>> => {
    const output = await repository.run(
      [
        'for-each-ref',
        `--count=${GIT_LIMITS.branches}`,
        '--format=%(refname:lstrip=2)%00%(HEAD)%00%(upstream:short)%00',
        'refs/heads',
      ],
      { signal },
    )
    if (output.code !== 0) return commandFailure(output, 'The branches could not be read.')
    return success(parseBranches(output.stdout.toString('utf8')))
  }

  /** The files a switch from HEAD to the branch writes or removes. */
  const switchedPaths = async (
    repository: Repository,
    name: string,
  ): Promise<OperationResult<readonly string[]>> => {
    const target = `refs/heads/${name}`
    const output = await repository.run(
      (await hasHead(repository))
        ? [
            'diff-tree',
            '-r',
            '-z',
            '--name-only',
            '--no-renames',
            '--ignore-submodules=none',
            'HEAD',
            target,
            '--',
          ]
        : ['ls-tree', '-r', '-z', '--name-only', '--full-tree', target, '--'],
    )
    if (output.code !== 0) return commandFailure(output, 'The branch could not be read.')
    return success(output.stdout.toString('utf8').split('\0').filter(Boolean))
  }

  const switchTo = (
    workspaceId: string,
    name: string,
    isNew: boolean,
  ): Promise<OperationResult> => {
    const problem = branchNameProblem(name)
    if (problem !== null) return Promise.resolve(failure('INVALID_ARGUMENT', problem))
    return mutating(workspaceId, async (repository, current) => {
      if (isNew) {
        const ref = await repository.run(['show-ref', '--verify', '-q', `refs/heads/${name}`])
        if (ref.code === 0) {
          return failure('ALREADY_EXISTS', 'A branch with that name already exists.')
        }
      } else {
        const branches = await readBranches(repository)
        if (!branches.ok) return branches
        if (!branches.value.some((branch) => branch.name === name)) {
          return failure('NOT_FOUND', 'There is no local branch with that name.')
        }
        const changed = await switchedPaths(repository, name)
        if (!changed.ok) return changed
        if (await crossesLink(current.workspace.root, changed.value)) {
          return failure(
            'NOT_AVAILABLE',
            'Switching would change files through a link or junction, possibly outside this folder. Remove the link or switch in a terminal.',
          )
        }
      }
      // `--quiet`: the summary Git prints otherwise runs `status` inside submodules, with their
      // own configuration, and `.gitmodules` can override `diff.ignoreSubmodules`.
      const flags = ['--quiet', '--no-guess', '--no-recurse-submodules']
      return run(
        repository,
        ['switch', ...flags, ...(isNew ? ['-c'] : []), name],
        isNew
          ? 'Git could not create the branch.'
          : 'Git refused to switch branches, for example because local changes would be overwritten. Commit or discard them first.',
      )
    })
  }

  return {
    getState: (workspaceId: string): Promise<OperationResult<GitRepositoryState>> => {
      const current = sessionFor(workspaceId)
      if (current === null) return Promise.resolve(stale())
      // One status at a time.
      return current.statusQueue(() => readState(current))
    },

    trust: async (workspaceId: string): Promise<OperationResult> => {
      const current = sessionFor(workspaceId)
      if (current === null) return stale()
      try {
        const before = await check(current)
        if (before.kind === 'unavailable') return failure('NOT_AVAILABLE', before.message)
        if (before.kind === 'ready') return success()
        const answer = await context.confirm({
          type: 'warning',
          title: 'PlanetoIDE',
          message: localize('Trust this repository?'),
          detail: [
            localize('Its local Git configuration has these settings:'),
            '',
            ...before.settings,
            ...(before.omitted > 0 ? [localize(`and ${before.omitted} more`)] : []),
            '',
            localize(
              'They can run programs on your computer. Trust the repository only if you know where it comes from.',
            ),
          ].join('\n'),
          buttons: [localize('Trust Repository'), localize('Cancel')],
          defaultId: 1,
          cancelId: 1,
          noLink: true,
        })
        if (answer === null) return failure('NOT_AVAILABLE', 'Another dialog is already open.')
        if (answer !== 0) return failure('CANCELLED', 'The repository was not trusted.')
        if (!isOpen(current)) return stale()
        const after = await check(current)
        if (!isOpen(current)) return stale()
        if (after.kind !== 'untrusted' || after.fingerprint !== before.fingerprint) {
          return failure('CANCELLED', 'The configuration changed meanwhile. Nothing was trusted.')
        }
        current.trusted = after.fingerprint
        scheduleChanged(current)
        return success()
      } catch (error) {
        return thrownFailure(error)
      }
    },

    getDiff: (workspaceId: string, path: WorkspacePath, isStaged: boolean) =>
      reading(workspaceId, (repository, current) => diffOf(repository, current, path, isStaged)),

    stage,
    unstage,
    discard,
    commit,

    listBranches: (workspaceId: string) =>
      reading(workspaceId, (repository, current) => readBranches(repository, current.reads.signal)),

    createBranch: (workspaceId: string, name: string) => switchTo(workspaceId, name, true),
    switchBranch: (workspaceId: string, name: string) => switchTo(workspaceId, name, false),

    getLog: (workspaceId: string, limit: number) =>
      reading<readonly GitCommit[]>(workspaceId, async (repository, current) =>
        (await hasHead(repository))
          ? readLog(repository, limit, current.reads.signal)
          : success([]),
      ),

    opened: (workspace: ToolWorkspace): void => {
      const current = sessionFor(workspace.id)
      if (current === null) return
      void lstat(join(workspace.root, '.git')).then(
        (stats) => {
          if (stats.isDirectory()) startWatching(current)
        },
        () => undefined,
      )
    },

    closed: (workspaceId: string): void => {
      if (session?.workspace.id === workspaceId) close()
    },

    filesChanged: (workspaceId: string): void => {
      if (session?.workspace.id === workspaceId) scheduleChanged(session)
    },
  }
}
