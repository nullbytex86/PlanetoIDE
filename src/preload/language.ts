/** `window.planeto.language`. Owner: language-engineer. */
import {
  LANGUAGE_EVENT,
  LANGUAGE_INVOKE,
  type LanguageDiagnosticsEvent,
  type LanguageStateEvent,
  type PlanetoLanguageApi,
} from '@shared/language'
import { invoke, subscribe } from './bridge'

function isObject(value: unknown): value is object {
  return typeof value === 'object' && value !== null
}

function isStateEvent(value: unknown): value is LanguageStateEvent {
  return (
    isObject(value) &&
    'workspaceId' in value &&
    typeof value.workspaceId === 'string' &&
    'status' in value &&
    (value.status === 'stopped' ||
      value.status === 'starting' ||
      value.status === 'ready' ||
      value.status === 'failed') &&
    'message' in value &&
    (value.message === null || typeof value.message === 'string')
  )
}

function isDiagnosticsEvent(value: unknown): value is LanguageDiagnosticsEvent {
  return (
    isObject(value) &&
    'workspaceId' in value &&
    typeof value.workspaceId === 'string' &&
    'path' in value &&
    typeof value.path === 'string' &&
    'version' in value &&
    (value.version === null || typeof value.version === 'number') &&
    'diagnostics' in value &&
    Array.isArray(value.diagnostics)
  )
}

export const languageApi: PlanetoLanguageApi | undefined = {
  getState: (workspaceId) => invoke(LANGUAGE_INVOKE.getState, workspaceId),
  openDocument: (workspaceId, document) =>
    invoke(LANGUAGE_INVOKE.openDocument, workspaceId, document),
  changeDocument: (workspaceId, document) =>
    invoke(LANGUAGE_INVOKE.changeDocument, workspaceId, document),
  closeDocument: (workspaceId, path) => invoke(LANGUAGE_INVOKE.closeDocument, workspaceId, path),
  hover: (workspaceId, request) => invoke(LANGUAGE_INVOKE.hover, workspaceId, request),
  complete: (workspaceId, request) => invoke(LANGUAGE_INVOKE.complete, workspaceId, request),
  getDefinition: (workspaceId, request) =>
    invoke(LANGUAGE_INVOKE.getDefinition, workspaceId, request),
  format: (workspaceId, request) => invoke(LANGUAGE_INVOKE.format, workspaceId, request),
  restart: (workspaceId) => invoke(LANGUAGE_INVOKE.restart, workspaceId),
  onStateChange: (listener) => subscribe(LANGUAGE_EVENT.stateChange, isStateEvent, listener),
  onDiagnostics: (listener) => subscribe(LANGUAGE_EVENT.diagnostics, isDiagnosticsEvent, listener),
}
