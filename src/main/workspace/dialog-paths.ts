/**
 * What a native dialog returned, before anything is done with it. Pure module (no electron). The
 * result is a path the user chose, and is checked like any other one.
 */
import { mkdir, realpath } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join, resolve, sep } from 'node:path'
import type { OperationResult, WorkspacePath } from '@shared/types'
import { entryNameProblem, isWorkspacePath } from '@shared/workspace-protocol'
import { failure, success } from '../core/ipc-guard'
import { isInsideOrEqual, isSamePath, realPathOrResolved, type GuardContext } from './path-guard'

const hasDotSegment = (path: string): boolean =>
  path.split(/[\\/]/).some((segment) => segment === '.' || segment === '..')

/**
 * The workspace path of a chosen file. Lexical only: links are refused by the path guard, which
 * every caller applies to the result.
 */
export function workspacePathOf(
  context: GuardContext,
  chosen: string,
): OperationResult<WorkspacePath> {
  if (
    !isAbsolute(chosen) ||
    hasDotSegment(chosen) ||
    !isInsideOrEqual(chosen, context.root) ||
    isSamePath(chosen, context.root)
  ) {
    return failure('INVALID_ARGUMENT', 'Choose a location inside the project.')
  }
  const path = chosen.slice(context.root.length).split(sep).filter(Boolean).join('/')
  return isWorkspacePath(path)
    ? success(path)
    : failure('INVALID_ARGUMENT', 'That name cannot be used in a project.')
}

/** A new project goes to a local drive: no UNC or device paths. */
function isLocalPath(path: string): boolean {
  if (!isAbsolute(path) || /^[\\/]{2}/.test(path)) return false
  return process.platform !== 'win32' || /^[a-z]:[\\/]/i.test(path)
}

/**
 * Creates the folder of a new project and returns its path. Nothing is replaced (`mkdir` throws
 * `EEXIST`), nothing is put into it, and no link is followed on the way.
 */
export async function createProjectFolder(
  chosen: string,
  userDataDirectory: string,
): Promise<OperationResult<string>> {
  if (!isLocalPath(chosen) || hasDotSegment(chosen)) {
    return failure('INVALID_ARGUMENT', 'Choose a folder on a local drive.')
  }
  const name = basename(chosen)
  const problem = entryNameProblem(name)
  if (problem !== null) return failure('INVALID_ARGUMENT', problem)

  const parent = resolve(dirname(chosen))
  const realParent = await realpath(parent)
  if (!isSamePath(realParent, parent)) {
    return failure('PERMISSION_DENIED', 'Links are not followed.')
  }
  const target = join(realParent, name)
  if (isInsideOrEqual(target, await realPathOrResolved(userDataDirectory))) {
    return failure('PERMISSION_DENIED', 'This location is used by PlanetoIDE.')
  }
  await mkdir(target)
  return success(target)
}
