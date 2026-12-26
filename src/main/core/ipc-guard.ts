/** Sender and argument validation of IPC requests. Pure module (no electron). */
import type { IpcInvokeChannel, IpcInvokeMap } from '@shared/ipc-channels'
import {
  APP_LOCALES,
  CLIPBOARD_COMMANDS,
  ZOOM_ACTIONS,
  type AppLocale,
  type ClipboardCommand,
  type OperationErrorCode,
  type OperationResult,
  type WriteFileRequest,
  type ZoomAction,
} from '@shared/types'
import { isMobilePlatforms, type ProjectContent } from '@shared/mobile'
import { entryNameProblem, isWorkspacePath, WORKSPACE_LIMITS } from '@shared/workspace-protocol'
import { hasExactKeys, isWorkspaceSession } from '../workspace/session'
import { originOf } from './origins'
import { localize } from './localize'

function isAppLocale(value: unknown): value is AppLocale {
  return APP_LOCALES.some((locale) => locale === value)
}

export interface SenderInfo {
  /** The request comes from the `webContents` of our own window. */
  readonly isOwnWindow: boolean
  readonly isMainFrame: boolean
  /** URL of the sending frame. */
  readonly url: string
}

export function isTrustedSender(sender: SenderInfo, rendererOrigin: string): boolean {
  return sender.isOwnWindow && sender.isMainFrame && originOf(sender.url) === rendererOrigin
}

export function failure(
  code: OperationErrorCode,
  message: string,
): Extract<OperationResult, { ok: false }> {
  return { ok: false, error: { code, message: localize(message) } }
}

export function success(): OperationResult
export function success<T>(value: T): OperationResult<T>
export function success(value?: unknown): OperationResult<unknown> {
  return { ok: true, value }
}

type Validator<C extends IpcInvokeChannel> = (
  args: readonly unknown[],
) => args is IpcInvokeMap[C]['args']

type ArgumentValidators = { readonly [C in IpcInvokeChannel]: Validator<C> }

/** Opaque ids issued by main (`workspaceId`, `recentId`). */
function isId(value: unknown): value is string {
  return typeof value === 'string' && value.length >= 1 && value.length <= 64
}

function isCount(value: unknown, minimum: number): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= minimum &&
    value <= WORKSPACE_LIMITS.unsavedCount
  )
}

function isClipboardCommand(value: unknown): value is ClipboardCommand {
  return CLIPBOARD_COMMANDS.some((command) => command === value)
}

function isZoomAction(value: unknown): value is ZoomAction {
  return ZOOM_ACTIONS.some((action) => action === value)
}

/** A lone surrogate would silently become U+FFFD on disk. */
const LONE_SURROGATE = /\p{Surrogate}/u

function isWriteRequest(value: unknown): value is WriteFileRequest {
  if (!hasExactKeys(value, ['path', 'content', 'eol', 'hasBom', 'expectedVersion'])) return false
  const { path, content, eol, hasBom, expectedVersion } = value
  return (
    isWorkspacePath(path) &&
    typeof content === 'string' &&
    content.length <= WORKSPACE_LIMITS.fileBytes &&
    !LONE_SURROGATE.test(content) &&
    (eol === 'lf' || eol === 'crlf') &&
    typeof hasBom === 'boolean' &&
    (expectedVersion === null ||
      (typeof expectedVersion === 'string' &&
        expectedVersion.length >= 1 &&
        expectedVersion.length <= 128))
  )
}

const noArguments = (args: readonly unknown[]): args is [] => args.length === 0

const workspaceOnly = (args: readonly unknown[]): args is [string] =>
  args.length === 1 && isId(args[0])

const workspaceAndPath = (args: readonly unknown[]): args is [string, string] =>
  args.length === 2 && isId(args[0]) && isWorkspacePath(args[1])

const ARGUMENT_VALIDATORS: ArgumentValidators = {
  'window:minimize': noArguments,
  'window:toggle-maximize': noArguments,
  'window:close': noArguments,
  'window:is-maximized': noArguments,
  'window:set-unsaved-count': (args): args is [number] => args.length === 1 && isCount(args[0], 0),
  'window:finish-close': (args): args is [number, boolean] =>
    args.length === 2 && Number.isSafeInteger(args[0]) && typeof args[1] === 'boolean',
  'window:run-clipboard-command': (args): args is [ClipboardCommand] =>
    args.length === 1 && isClipboardCommand(args[0]),
  'window:toggle-dev-tools': noArguments,
  'window:zoom': (args): args is [ZoomAction] => args.length === 1 && isZoomAction(args[0]),
  'workspace:open-folder': noArguments,
  'workspace:project-location': (args): args is [boolean] =>
    args.length === 1 && typeof args[0] === 'boolean',
  // A name only, never a path; no platforms means an empty project.
  'workspace:create-project': (args): args is [string, ProjectContent] =>
    args.length === 2 &&
    typeof args[0] === 'string' &&
    entryNameProblem(args[0]) === null &&
    (args[1] === 'swiftui' ||
      (Array.isArray(args[1]) && args[1].length === 0) ||
      isMobilePlatforms(args[1])),
  'workspace:pick-file': workspaceOnly,
  'workspace:pick-save-path': workspaceAndPath,
  'workspace:open-recent': workspaceOnly,
  'workspace:restore': noArguments,
  'workspace:close-folder': workspaceOnly,
  'workspace:get-recent-folders': noArguments,
  'workspace:save-session': (args): args is IpcInvokeMap['workspace:save-session']['args'] =>
    args.length === 2 && isId(args[0]) && isWorkspaceSession(args[1]),
  'workspace:confirm-unsaved': (args): args is [number] => args.length === 1 && isCount(args[0], 1),
  // The root (`''`) can be listed and nothing else.
  'workspace:list-directory': (args): args is [string, string] =>
    args.length === 2 && isId(args[0]) && (args[1] === '' || isWorkspacePath(args[1])),
  'workspace:read-file': workspaceAndPath,
  'workspace:write-file': (args): args is [string, WriteFileRequest] =>
    args.length === 2 && isId(args[0]) && isWriteRequest(args[1]),
  'workspace:create-file': workspaceAndPath,
  'workspace:create-directory': workspaceAndPath,
  'workspace:rename-entry': (args): args is [string, string, string] =>
    args.length === 3 &&
    isId(args[0]) &&
    isWorkspacePath(args[1]) &&
    typeof args[2] === 'string' &&
    entryNameProblem(args[2]) === null,
  'workspace:trash-entry': workspaceAndPath,
  'preview:start': workspaceAndPath,
  'preview:open-external': workspaceAndPath,
  'app:get-info': noArguments,
  'app:set-language': (args): args is [AppLocale] => args.length === 1 && isAppLocale(args[0]),
}

type Handler<C extends IpcInvokeChannel> = (
  ...args: IpcInvokeMap[C]['args']
) => IpcInvokeMap[C]['result'] | Promise<IpcInvokeMap[C]['result']>

export type IpcHandlers = { readonly [C in IpcInvokeChannel]: Handler<C> }

/**
 * Runs the handler of `channel` only for a trusted sender with valid arguments. Never rejects:
 * every failure, including a thrown handler, is an `OperationResult`.
 */
export async function guardedInvoke<C extends IpcInvokeChannel>(
  channel: C,
  trusted: boolean,
  args: readonly unknown[],
  handlers: IpcHandlers,
  onError: (error: unknown) => void = () => undefined,
): Promise<IpcInvokeMap[C]['result'] | Extract<OperationResult, { ok: false }>> {
  if (!trusted) return failure('UNAUTHORIZED_SENDER', 'The request was rejected.')
  try {
    const isValid: Validator<C> = ARGUMENT_VALIDATORS[channel]
    if (!isValid(args)) return failure('INVALID_ARGUMENT', 'The request has invalid arguments.')
    const handler: Handler<C> = handlers[channel]
    return await handler(...args)
  } catch (error) {
    onError(error)
    return failure('INTERNAL', 'The operation failed.')
  }
}
