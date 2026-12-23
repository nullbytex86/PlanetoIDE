/** Argument validation of the terminal channels. */
import {
  TERMINAL_INVOKE,
  TERMINAL_LIMITS,
  TERMINAL_PROFILE_IDS,
  type TerminalInvokeMap,
} from '@shared/terminal'
import type { TerminalSize } from '@shared/types'
import type { ToolArgs, ToolValidators } from '../core/tool-domain'
import { hasExactKeys } from '../workspace/session'

type Args<C extends keyof TerminalInvokeMap> = ToolArgs<TerminalInvokeMap, C>

function isId(value: unknown): value is string {
  return typeof value === 'string' && value.length >= 1 && value.length <= 64
}

function isIntegerIn(value: unknown, minimum: number, maximum: number): value is number {
  return (
    typeof value === 'number' && Number.isInteger(value) && value >= minimum && value <= maximum
  )
}

function isSize(value: unknown): value is TerminalSize {
  return (
    hasExactKeys(value, ['cols', 'rows']) &&
    isIntegerIn(value.cols, TERMINAL_LIMITS.minCols, TERMINAL_LIMITS.maxCols) &&
    isIntegerIn(value.rows, TERMINAL_LIMITS.minRows, TERMINAL_LIMITS.maxRows)
  )
}

const twoIds = (args: readonly unknown[]): boolean => isId(args[0]) && isId(args[1])

export const TERMINAL_VALIDATORS: ToolValidators<TerminalInvokeMap> = {
  [TERMINAL_INVOKE.listProfiles]: (args): args is Args<typeof TERMINAL_INVOKE.listProfiles> =>
    args.length === 1 && isId(args[0]),
  [TERMINAL_INVOKE.create]: (args): args is Args<typeof TERMINAL_INVOKE.create> =>
    args.length === 3 &&
    isId(args[0]) &&
    TERMINAL_PROFILE_IDS.some((id) => id === args[1]) &&
    isSize(args[2]),
  [TERMINAL_INVOKE.write]: (args): args is Args<typeof TERMINAL_INVOKE.write> =>
    args.length === 3 &&
    twoIds(args) &&
    typeof args[2] === 'string' &&
    args[2].length >= 1 &&
    args[2].length <= TERMINAL_LIMITS.writeChars,
  [TERMINAL_INVOKE.resize]: (args): args is Args<typeof TERMINAL_INVOKE.resize> =>
    args.length === 3 && twoIds(args) && isSize(args[2]),
  [TERMINAL_INVOKE.acknowledge]: (args): args is Args<typeof TERMINAL_INVOKE.acknowledge> =>
    args.length === 3 && twoIds(args) && isIntegerIn(args[2], 0, Number.MAX_SAFE_INTEGER),
  [TERMINAL_INVOKE.close]: (args): args is Args<typeof TERMINAL_INVOKE.close> =>
    args.length === 2 && twoIds(args),
}
