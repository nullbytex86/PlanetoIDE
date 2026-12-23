/**
 * Maps workspace paths to real files without following links out of (or around) the root.
 * Pure module (no electron).
 */
import { lstat, realpath } from 'node:fs/promises'
import { join, resolve, sep } from 'node:path'
import type { OperationResult, WorkspacePath } from '@shared/types'
import { isWorkspacePath } from '@shared/workspace-protocol'
import { failure, success } from '../core/ipc-guard'
import { errorCode } from './fs-errors'

export interface GuardContext {
  /** `realpath` of the opened folder. */
  readonly root: string
  /** `realpath` of `userData`: nothing inside it is ever accessed. */
  readonly protectedDirectory: string
}

/** Windows file names are case-insensitive. */
function comparable(path: string): string {
  return process.platform === 'win32' ? path.toLowerCase() : path
}

export function isSamePath(first: string, second: string): boolean {
  return comparable(first) === comparable(second)
}

export function isInsideOrEqual(path: string, directory: string): boolean {
  const parent = comparable(directory)
  const child = comparable(path)
  return child === parent || child.startsWith(parent.endsWith(sep) ? parent : parent + sep)
}

/** `realpath`, or the resolved path when the directory does not exist (yet). */
export async function realPathOrResolved(path: string): Promise<string> {
  try {
    return await realpath(path)
  } catch {
    return resolve(path)
  }
}

const linkRefused = () => failure('PERMISSION_DENIED', 'Links are not followed.')

const protectedRefused = () =>
  failure('PERMISSION_DENIED', 'This location is used by PlanetoIDE and cannot be accessed.')

function expectedTarget(context: GuardContext, path: WorkspacePath): OperationResult<string> {
  if (path !== '' && !isWorkspacePath(path)) {
    return failure('INVALID_ARGUMENT', 'The path is not valid.')
  }
  const target = path === '' ? context.root : join(context.root, ...path.split('/'))
  if (isInsideOrEqual(target, context.protectedDirectory)) return protectedRefused()
  return success(target)
}

/**
 * Equality, not containment: the real path must be the requested one, which rejects symbolic
 * links, junctions and 8.3 aliases. Throws the Node error when the target does not exist.
 */
async function verifyReal(target: string): Promise<OperationResult<string>> {
  const real = await realpath(target)
  return isSamePath(real, target) ? success(real) : linkRefused()
}

/** An existing entry, or the root for `''`. Throws `ENOENT` and similar. */
export async function resolveExisting(
  context: GuardContext,
  path: WorkspacePath,
): Promise<OperationResult<string>> {
  const expected = expectedTarget(context, path)
  return expected.ok ? verifyReal(expected.value) : expected
}

export interface ResolvedTarget {
  readonly target: string
  readonly exists: boolean
}

/** An entry that may be missing; its parent folder must exist and be real. */
export async function resolveTarget(
  context: GuardContext,
  path: WorkspacePath,
): Promise<OperationResult<ResolvedTarget>> {
  const expected = expectedTarget(context, path)
  if (!expected.ok) return expected
  if (path === '') return failure('INVALID_ARGUMENT', 'The path is not valid.')
  const separator = path.lastIndexOf('/')
  const parent = await resolveExisting(context, separator < 0 ? '' : path.slice(0, separator))
  if (!parent.ok) return parent
  const target = join(parent.value, path.slice(separator + 1))
  try {
    await lstat(target)
  } catch (error) {
    if (errorCode(error) === 'ENOENT') return success({ target, exists: false })
    throw error
  }
  const real = await verifyReal(target)
  return real.ok ? success({ target: real.value, exists: true }) : real
}

/** Moving or removing a folder that contains `userData` would move the state file with it. */
export function containsProtected(context: GuardContext, target: string): boolean {
  return isInsideOrEqual(context.protectedDirectory, target)
}
