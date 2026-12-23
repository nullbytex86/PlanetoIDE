/**
 * Language service contract v1.2 (PHASE 4). FROZEN: change only through a CONTRACT CHANGE REQUEST.
 *
 * TypeScript and JavaScript only, by the bundled server in its own process. LSP stays inside main:
 * the renderer sees workspace paths and 1-based positions, never URIs. Text from the server is
 * untrusted: it may quote the opened project.
 */
import type {
  Diagnostic,
  OperationResult,
  TextPosition,
  TextRange,
  Unsubscribe,
  WorkspacePath,
} from './types'

export const LANGUAGE_LIMITS = {
  /** Documents open in the server at the same time. */
  openDocuments: 50,
  /** UTF-16 units; longer documents get no language features. */
  documentChars: 1024 * 1024,
  diagnosticsPerFile: 1000,
  completionItems: 500,
  locations: 200,
  /** UTF-16 units of one hover or completion detail. */
  textChars: 20_000,
  requestTimeoutMs: 10_000,
  /** Automatic restarts after a crash, per opened folder. */
  restarts: 3,
} as const

/** Extensions main accepts, lower case. */
export const LANGUAGE_FILE_EXTENSIONS = [
  '.ts',
  '.tsx',
  '.mts',
  '.cts',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
] as const

/** `stopped`: no document needs it. `failed`: it could not start, or crashed too often. */
export type LanguageServerStatus = 'stopped' | 'starting' | 'ready' | 'failed'

export interface LanguageServerState {
  readonly status: LanguageServerStatus
  /** UI text; `null` unless `failed`. */
  readonly message: string | null
}

export interface LanguageStateEvent extends LanguageServerState {
  readonly workspaceId: string
}

/** The whole text, as shown in the editor (LF, no BOM), saved or not. */
export interface LanguageDocument {
  readonly path: WorkspacePath
  /** Higher after every change. Starts over when the document is opened again. */
  readonly version: number
  readonly content: string
}

/** Names a position in one version of an open document. */
export interface LanguagePositionRequest {
  readonly path: WorkspacePath
  readonly version: number
  readonly position: TextPosition
}

export interface LanguageFormatRequest {
  readonly path: WorkspacePath
  readonly version: number
  readonly tabSize: number
  readonly insertSpaces: boolean
}

export interface LanguageTextEdit {
  readonly range: TextRange
  readonly newText: string
}

export interface LanguageHover {
  /** Markdown. Render without HTML and without command links. */
  readonly markdown: string
  readonly range: TextRange | null
}

export type LanguageCompletionKind =
  | 'class'
  | 'constant'
  | 'enum'
  | 'enum-member'
  | 'field'
  | 'file'
  | 'folder'
  | 'function'
  | 'interface'
  | 'keyword'
  | 'method'
  | 'module'
  | 'property'
  | 'text'
  | 'type-parameter'
  | 'variable'

export interface LanguageCompletionItem {
  readonly label: string
  readonly kind: LanguageCompletionKind
  readonly detail: string | null
  /** Plain text, never a snippet. */
  readonly insertText: string
  /** Text to replace; `null`: the word at the position. */
  readonly range: TextRange | null
  readonly sortText: string | null
  readonly filterText: string | null
}

export interface LanguageCompletionList {
  readonly items: readonly LanguageCompletionItem[]
  /** Ask again when the user types on. */
  readonly isIncomplete: boolean
}

export interface LanguageLocation {
  readonly path: WorkspacePath
  readonly range: TextRange
}

export interface LanguageDefinition {
  readonly locations: readonly LanguageLocation[]
  /** Definitions that cannot be opened, e.g. in the bundled TypeScript library. */
  readonly outsideWorkspace: number
}

/** Replaces all earlier diagnostics of the file; an empty list clears them. */
export interface LanguageDiagnosticsEvent {
  readonly workspaceId: string
  readonly path: WorkspacePath
  /** Document version they describe; `null` when the server did not say. */
  readonly version: number | null
  readonly diagnostics: readonly Diagnostic[]
}

/**
 * Requests about a `version` other than the current one answer `CANCELLED`; about a document that
 * is not open, `NOT_FOUND`; without a running server, `NOT_AVAILABLE`.
 */
export interface PlanetoLanguageApi {
  getState(workspaceId: string): Promise<OperationResult<LanguageServerState>>
  /** Starts the server when needed; does not wait for it. Opening an open document replaces it. */
  openDocument(workspaceId: string, document: LanguageDocument): Promise<OperationResult>
  changeDocument(workspaceId: string, document: LanguageDocument): Promise<OperationResult>
  /** Also clears the diagnostics of the file. */
  closeDocument(workspaceId: string, path: WorkspacePath): Promise<OperationResult>
  hover(
    workspaceId: string,
    request: LanguagePositionRequest,
  ): Promise<OperationResult<LanguageHover | null>>
  complete(
    workspaceId: string,
    request: LanguagePositionRequest,
  ): Promise<OperationResult<LanguageCompletionList>>
  getDefinition(
    workspaceId: string,
    request: LanguagePositionRequest,
  ): Promise<OperationResult<LanguageDefinition>>
  format(
    workspaceId: string,
    request: LanguageFormatRequest,
  ): Promise<OperationResult<readonly LanguageTextEdit[]>>
  /** Starts the server again after `failed`, with the documents that are open. */
  restart(workspaceId: string): Promise<OperationResult>
  onStateChange(listener: (event: LanguageStateEvent) => void): Unsubscribe
  onDiagnostics(listener: (event: LanguageDiagnosticsEvent) => void): Unsubscribe
}

export const LANGUAGE_INVOKE = {
  getState: 'language:get-state',
  openDocument: 'language:open-document',
  changeDocument: 'language:change-document',
  closeDocument: 'language:close-document',
  hover: 'language:hover',
  complete: 'language:complete',
  getDefinition: 'language:get-definition',
  format: 'language:format',
  restart: 'language:restart',
} as const

export const LANGUAGE_EVENT = {
  stateChange: 'language:state-change',
  diagnostics: 'language:diagnostics',
} as const

export interface LanguageInvokeMap {
  [LANGUAGE_INVOKE.getState]: {
    args: [workspaceId: string]
    result: OperationResult<LanguageServerState>
  }
  [LANGUAGE_INVOKE.openDocument]: {
    args: [workspaceId: string, document: LanguageDocument]
    result: OperationResult
  }
  [LANGUAGE_INVOKE.changeDocument]: {
    args: [workspaceId: string, document: LanguageDocument]
    result: OperationResult
  }
  [LANGUAGE_INVOKE.closeDocument]: {
    args: [workspaceId: string, path: WorkspacePath]
    result: OperationResult
  }
  [LANGUAGE_INVOKE.hover]: {
    args: [workspaceId: string, request: LanguagePositionRequest]
    result: OperationResult<LanguageHover | null>
  }
  [LANGUAGE_INVOKE.complete]: {
    args: [workspaceId: string, request: LanguagePositionRequest]
    result: OperationResult<LanguageCompletionList>
  }
  [LANGUAGE_INVOKE.getDefinition]: {
    args: [workspaceId: string, request: LanguagePositionRequest]
    result: OperationResult<LanguageDefinition>
  }
  [LANGUAGE_INVOKE.format]: {
    args: [workspaceId: string, request: LanguageFormatRequest]
    result: OperationResult<readonly LanguageTextEdit[]>
  }
  [LANGUAGE_INVOKE.restart]: { args: [workspaceId: string]; result: OperationResult }
}

export interface LanguageEventMap {
  [LANGUAGE_EVENT.stateChange]: { args: [event: LanguageStateEvent] }
  [LANGUAGE_EVENT.diagnostics]: { args: [event: LanguageDiagnosticsEvent] }
}

export const LANGUAGE_INVOKE_ALLOWLIST: readonly (keyof LanguageInvokeMap)[] = [
  LANGUAGE_INVOKE.getState,
  LANGUAGE_INVOKE.openDocument,
  LANGUAGE_INVOKE.changeDocument,
  LANGUAGE_INVOKE.closeDocument,
  LANGUAGE_INVOKE.hover,
  LANGUAGE_INVOKE.complete,
  LANGUAGE_INVOKE.getDefinition,
  LANGUAGE_INVOKE.format,
  LANGUAGE_INVOKE.restart,
]

export const LANGUAGE_EVENT_ALLOWLIST: readonly (keyof LanguageEventMap)[] = [
  LANGUAGE_EVENT.stateChange,
  LANGUAGE_EVENT.diagnostics,
]
