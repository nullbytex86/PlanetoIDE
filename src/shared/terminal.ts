/**
 * Integrated terminal contract v1.2 (PHASE 4). FROZEN: change only through a CONTRACT CHANGE REQUEST.
 *
 * Main owns the profiles, executables, arguments, environment and working directory (the open
 * folder). The renderer only picks a profile id. Output is untrusted text for the terminal emulator.
 */
import type { OperationResult, TerminalSession, TerminalSize, Unsubscribe } from './types'

export const TERMINAL_LIMITS = {
  sessions: 8,
  minCols: 2,
  maxCols: 500,
  minRows: 1,
  maxRows: 200,
  /** UTF-16 units of one `write`; the renderer splits a longer paste, never inside a surrogate pair. */
  writeChars: 64 * 1024,
  /** UTF-16 units of one `terminal:data` event. */
  dataChars: 64 * 1024,
  /** Main pauses the PTY above this many sent but unacknowledged UTF-16 units... */
  pauseAboveChars: 512 * 1024,
  /** ...and resumes it below this many. */
  resumeBelowChars: 128 * 1024,
  /** Lines kept by the renderer for one session. */
  scrollbackLines: 5000,
} as const

export const TERMINAL_PROFILE_IDS = ['powershell', 'pwsh', 'cmd', 'wsl'] as const
export type TerminalProfileId = (typeof TERMINAL_PROFILE_IDS)[number]

/** Only profiles that work on this computer are listed. */
export interface TerminalProfile {
  readonly id: TerminalProfileId
  readonly label: string
  /** Exactly one listed profile is the default. */
  readonly isDefault: boolean
}

export interface TerminalDataEvent {
  readonly workspaceId: string
  readonly sessionId: string
  readonly data: string
}

/** The last event of a session. Not sent for sessions killed because the folder was closed. */
export interface TerminalExitEvent {
  readonly workspaceId: string
  readonly sessionId: string
  readonly exitCode: number
}

export interface PlanetoTerminalApi {
  listProfiles(workspaceId: string): Promise<OperationResult<readonly TerminalProfile[]>>
  /**
   * Starts a shell in the open folder. It sends no data until the first `acknowledge`, so the
   * caller cannot miss output. Over `TERMINAL_LIMITS.sessions`: `NOT_AVAILABLE`.
   */
  create(
    workspaceId: string,
    profileId: TerminalProfileId,
    size: TerminalSize,
  ): Promise<OperationResult<TerminalSession>>
  write(workspaceId: string, sessionId: string, data: string): Promise<OperationResult>
  resize(workspaceId: string, sessionId: string, size: TerminalSize): Promise<OperationResult>
  /**
   * Flow control. `chars` is the number of UTF-16 units processed since the previous call. Call it
   * with `0` once after `create`, when the listeners are ready.
   */
  acknowledge(workspaceId: string, sessionId: string, chars: number): Promise<OperationResult>
  /** Kills the shell and its console processes. */
  close(workspaceId: string, sessionId: string): Promise<OperationResult>
  onData(listener: (event: TerminalDataEvent) => void): Unsubscribe
  onExit(listener: (event: TerminalExitEvent) => void): Unsubscribe
}

export const TERMINAL_INVOKE = {
  listProfiles: 'terminal:list-profiles',
  create: 'terminal:create',
  write: 'terminal:write',
  resize: 'terminal:resize',
  acknowledge: 'terminal:acknowledge',
  close: 'terminal:close',
} as const

export const TERMINAL_EVENT = {
  data: 'terminal:data',
  exit: 'terminal:exit',
} as const

export interface TerminalInvokeMap {
  [TERMINAL_INVOKE.listProfiles]: {
    args: [workspaceId: string]
    result: OperationResult<readonly TerminalProfile[]>
  }
  [TERMINAL_INVOKE.create]: {
    args: [workspaceId: string, profileId: TerminalProfileId, size: TerminalSize]
    result: OperationResult<TerminalSession>
  }
  [TERMINAL_INVOKE.write]: {
    args: [workspaceId: string, sessionId: string, data: string]
    result: OperationResult
  }
  [TERMINAL_INVOKE.resize]: {
    args: [workspaceId: string, sessionId: string, size: TerminalSize]
    result: OperationResult
  }
  [TERMINAL_INVOKE.acknowledge]: {
    args: [workspaceId: string, sessionId: string, chars: number]
    result: OperationResult
  }
  [TERMINAL_INVOKE.close]: {
    args: [workspaceId: string, sessionId: string]
    result: OperationResult
  }
}

export interface TerminalEventMap {
  [TERMINAL_EVENT.data]: { args: [event: TerminalDataEvent] }
  [TERMINAL_EVENT.exit]: { args: [event: TerminalExitEvent] }
}

export const TERMINAL_INVOKE_ALLOWLIST: readonly (keyof TerminalInvokeMap)[] = [
  TERMINAL_INVOKE.listProfiles,
  TERMINAL_INVOKE.create,
  TERMINAL_INVOKE.write,
  TERMINAL_INVOKE.resize,
  TERMINAL_INVOKE.acknowledge,
  TERMINAL_INVOKE.close,
]

export const TERMINAL_EVENT_ALLOWLIST: readonly (keyof TerminalEventMap)[] = [
  TERMINAL_EVENT.data,
  TERMINAL_EVENT.exit,
]
