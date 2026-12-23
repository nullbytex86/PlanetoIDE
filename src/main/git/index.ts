/** Git source control (PHASE 4): the IPC domain. Owner: git-engineer. */
import {
  GIT_INVOKE,
  GIT_INVOKE_ALLOWLIST,
  GIT_LIMITS,
  type GitEventMap,
  type GitInvokeMap,
} from '@shared/git'
import type { WorkspacePath } from '@shared/types'
import { isWorkspacePath } from '@shared/workspace-protocol'
import type { ToolContext, ToolDomain, ToolValidators } from '../core/tool-domain'
import { createGitService, type GitServiceOptions } from './service'

/** Opaque ids issued by main. */
const isId = (value: unknown): value is string =>
  typeof value === 'string' && value.length >= 1 && value.length <= 64

const isPaths = (value: unknown): value is readonly WorkspacePath[] =>
  Array.isArray(value) &&
  value.length >= 1 &&
  value.length <= GIT_LIMITS.paths &&
  value.every(isWorkspacePath)

/** The rules of branch names are checked by the handler, which can say what is wrong. */
const isName = (value: unknown): value is string =>
  typeof value === 'string' && value.length <= GIT_LIMITS.branchNameChars

const isMessage = (value: unknown): value is string =>
  typeof value === 'string' &&
  value.length <= GIT_LIMITS.messageChars &&
  value.trim() !== '' &&
  !value.includes('\0') &&
  !/\p{Surrogate}/u.test(value)

const onlyId = (args: readonly unknown[]): args is [string] => args.length === 1 && isId(args[0])
const idAndPaths = (args: readonly unknown[]): args is [string, readonly WorkspacePath[]] =>
  args.length === 2 && isId(args[0]) && isPaths(args[1])
const idAndName = (args: readonly unknown[]): args is [string, string] =>
  args.length === 2 && isId(args[0]) && isName(args[1])

const validators: ToolValidators<GitInvokeMap> = {
  [GIT_INVOKE.getState]: onlyId,
  [GIT_INVOKE.trust]: onlyId,
  [GIT_INVOKE.getDiff]: (args): args is [string, WorkspacePath, boolean] =>
    args.length === 3 && isId(args[0]) && isWorkspacePath(args[1]) && typeof args[2] === 'boolean',
  [GIT_INVOKE.stage]: idAndPaths,
  [GIT_INVOKE.unstage]: idAndPaths,
  [GIT_INVOKE.discard]: idAndPaths,
  [GIT_INVOKE.commit]: (args): args is [string, string] =>
    args.length === 2 && isId(args[0]) && isMessage(args[1]),
  [GIT_INVOKE.listBranches]: onlyId,
  [GIT_INVOKE.createBranch]: idAndName,
  [GIT_INVOKE.switchBranch]: idAndName,
  [GIT_INVOKE.getLog]: (args): args is [string, number] => {
    const limit = args[1]
    return (
      args.length === 2 &&
      isId(args[0]) &&
      typeof limit === 'number' &&
      Number.isInteger(limit) &&
      limit >= 1 &&
      limit <= GIT_LIMITS.logEntries
    )
  },
}

export function createGitDomain(
  context: ToolContext<GitEventMap>,
  options: GitServiceOptions = {},
): ToolDomain<GitInvokeMap> {
  const git = createGitService(context, options)
  return {
    allowlist: GIT_INVOKE_ALLOWLIST,
    validators,
    handlers: {
      [GIT_INVOKE.getState]: git.getState,
      [GIT_INVOKE.trust]: git.trust,
      [GIT_INVOKE.getDiff]: git.getDiff,
      [GIT_INVOKE.stage]: git.stage,
      [GIT_INVOKE.unstage]: git.unstage,
      [GIT_INVOKE.discard]: git.discard,
      [GIT_INVOKE.commit]: git.commit,
      [GIT_INVOKE.listBranches]: git.listBranches,
      [GIT_INVOKE.createBranch]: git.createBranch,
      [GIT_INVOKE.switchBranch]: git.switchBranch,
      [GIT_INVOKE.getLog]: git.getLog,
    },
    onWorkspaceOpened: git.opened,
    onWorkspaceClosed: git.closed,
    onFilesChanged: (change) => git.filesChanged(change.workspaceId),
  }
}
