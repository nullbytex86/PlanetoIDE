/** Argument validators of the language channels. Pure module. */
import type { LanguageInvokeMap } from '@shared/language'
import { isWorkspacePath } from '@shared/workspace-protocol'
import type { ToolValidators } from '../core/tool-domain'
import { hasExactKeys } from '../workspace/session'

function isId(value: unknown): value is string {
  return typeof value === 'string' && value.length >= 1 && value.length <= 64
}

function isPositive(value: unknown, maximum = Number.MAX_SAFE_INTEGER): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 1 && value <= maximum
}

/** The size limit is checked by the service, which answers `TOO_LARGE`. */
function isDocument(value: unknown): boolean {
  return (
    hasExactKeys(value, ['path', 'version', 'content']) &&
    isWorkspacePath(value.path) &&
    isPositive(value.version) &&
    typeof value.content === 'string'
  )
}

function isPositionRequest(value: unknown): boolean {
  return (
    hasExactKeys(value, ['path', 'version', 'position']) &&
    isWorkspacePath(value.path) &&
    isPositive(value.version) &&
    hasExactKeys(value.position, ['line', 'column']) &&
    isPositive(value.position.line) &&
    isPositive(value.position.column)
  )
}

function isFormatRequest(value: unknown): boolean {
  return (
    hasExactKeys(value, ['path', 'version', 'tabSize', 'insertSpaces']) &&
    isWorkspacePath(value.path) &&
    isPositive(value.version) &&
    isPositive(value.tabSize, 16) &&
    typeof value.insertSpaces === 'boolean'
  )
}

type Args<C extends keyof LanguageInvokeMap> = LanguageInvokeMap[C]['args']

function withRequest<C extends keyof LanguageInvokeMap>(isRequest: (value: unknown) => boolean) {
  return (args: readonly unknown[]): args is Args<C> =>
    args.length === 2 && isId(args[0]) && isRequest(args[1])
}

const workspaceOnly = (args: readonly unknown[]): args is [string] =>
  args.length === 1 && isId(args[0])

export const LANGUAGE_VALIDATORS: ToolValidators<LanguageInvokeMap> = {
  'language:get-state': workspaceOnly,
  'language:open-document': withRequest<'language:open-document'>(isDocument),
  'language:change-document': withRequest<'language:change-document'>(isDocument),
  'language:close-document': withRequest<'language:close-document'>(isWorkspacePath),
  'language:hover': withRequest<'language:hover'>(isPositionRequest),
  'language:complete': withRequest<'language:complete'>(isPositionRequest),
  'language:get-definition': withRequest<'language:get-definition'>(isPositionRequest),
  'language:format': withRequest<'language:format'>(isFormatRequest),
  'language:restart': workspaceOnly,
}
