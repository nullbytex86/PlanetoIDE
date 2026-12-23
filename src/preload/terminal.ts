/** `window.planeto.terminal`. Owner: terminal-engineer. */
import {
  TERMINAL_EVENT,
  TERMINAL_INVOKE,
  TERMINAL_LIMITS,
  type PlanetoTerminalApi,
  type TerminalDataEvent,
  type TerminalExitEvent,
} from '@shared/terminal'
import { invoke, subscribe } from './bridge'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isSessionEvent(value: unknown): value is Record<string, unknown> {
  return (
    isRecord(value) &&
    typeof value['workspaceId'] === 'string' &&
    typeof value['sessionId'] === 'string'
  )
}

function isDataEvent(value: unknown): value is TerminalDataEvent {
  if (!isSessionEvent(value)) return false
  const data = value['data']
  return typeof data === 'string' && data.length <= TERMINAL_LIMITS.dataChars
}

function isExitEvent(value: unknown): value is TerminalExitEvent {
  return isSessionEvent(value) && Number.isInteger(value['exitCode'])
}

export const terminalApi: PlanetoTerminalApi | undefined = {
  listProfiles: (workspaceId) => invoke(TERMINAL_INVOKE.listProfiles, workspaceId),
  create: (workspaceId, profileId, size) =>
    invoke(TERMINAL_INVOKE.create, workspaceId, profileId, { cols: size.cols, rows: size.rows }),
  write: (workspaceId, sessionId, data) =>
    invoke(TERMINAL_INVOKE.write, workspaceId, sessionId, data),
  resize: (workspaceId, sessionId, size) =>
    invoke(TERMINAL_INVOKE.resize, workspaceId, sessionId, { cols: size.cols, rows: size.rows }),
  acknowledge: (workspaceId, sessionId, chars) =>
    invoke(TERMINAL_INVOKE.acknowledge, workspaceId, sessionId, chars),
  close: (workspaceId, sessionId) => invoke(TERMINAL_INVOKE.close, workspaceId, sessionId),
  onData: (listener) => subscribe(TERMINAL_EVENT.data, isDataEvent, listener),
  onExit: (listener) => subscribe(TERMINAL_EVENT.exit, isExitEvent, listener),
}
