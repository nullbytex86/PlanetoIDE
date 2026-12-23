/**
 * One language server per open folder: document mirror, lifecycle with limited restarts, and the
 * requests of the renderer. The process is injected, so the module runs against a fake server.
 */
import { extname, resolve } from 'node:path'
import {
  LANGUAGE_FILE_EXTENSIONS,
  LANGUAGE_LIMITS,
  type LanguageDocument,
  type LanguageEventMap,
  type LanguageInvokeMap,
  type LanguageLocation,
  type LanguagePositionRequest,
  type LanguageServerState,
} from '@shared/language'
import type { OperationResult, WorkspaceChange, WorkspacePath } from '@shared/types'
import { isWorkspacePath } from '@shared/workspace-protocol'
import { failure, success } from '../core/ipc-guard'
import { createSerialQueue, type SerialQueue } from '../core/serial-queue'
import type { ToolContext, ToolHandlers, ToolWorkspace } from '../core/tool-domain'
import { isSamePath, resolveExisting } from '../workspace/path-guard'
import { createRpcConnection, isRecord, type RpcConnection, RpcError } from './rpc'
import { createSanitizer, type Sanitize } from './sanitize'
import type { ServerBundle, ServerProcess } from './server-process'
import {
  translateCompletion,
  translateDiagnostics,
  translateEdits,
  translateHover,
  translateLocations,
  wordBefore,
} from './translate'
import { TRUST_ANSWER, TRUST_QUESTION, UNTRUSTED_MESSAGE } from './trust'
import { comparablePath, fromFileUri, toFileUri } from './uri'
import { localize } from '../core/localize'

export interface LanguageDependencies {
  readonly findBundle: () => ServerBundle | null
  readonly launch: (bundle: ServerBundle) => ServerProcess
  readonly restartDelayMs?: number
  readonly startTimeoutMs?: number
  readonly requestTimeoutMs?: number
}

export interface LanguageServiceDomain {
  readonly handlers: ToolHandlers<LanguageInvokeMap>
  onWorkspaceClosed(workspaceId: string): void
  onFilesChanged(change: WorkspaceChange): void
}

interface OpenDocument {
  readonly path: WorkspacePath
  readonly languageId: string
  version: number
  content: string
}

interface RunningServer {
  readonly process: ServerProcess
  readonly rpc: RpcConnection
  readonly bundle: ServerBundle
  isReady: boolean
  /** `window/logMessage` naming the TypeScript in use. */
  typescriptLog: string | null
}

interface Session {
  readonly workspace: ToolWorkspace
  readonly documents: Map<string, OpenDocument>
  /** Keeps open, change and close in the order they arrived. */
  readonly queue: SerialQueue
  state: LanguageServerState
  server: RunningServer | null
  restarts: number
  restartTimer: NodeJS.Timeout | null
  isDisposed: boolean
  /** Granted by the user for this opened folder; never stored. */
  isTrusted: boolean
  isAsking: boolean
}

/** A log line is cut before it is matched. */
const MAX_LOG_CHARS = 4096
const MISSING_BUNDLE = 'The bundled TypeScript language service is missing.'
const WRONG_TYPESCRIPT = 'The language server did not use the bundled TypeScript and was stopped.'
const GAVE_UP = 'The language server stopped repeatedly. Restart it to try again.'

const stale = () => failure('STALE_WORKSPACE', 'This folder is no longer open.')
const notOpen = () => failure('NOT_FOUND', 'The document is not open in the language service.')
const outdated = () => failure('CANCELLED', 'The document has changed since the request.')
const notRunning = () => failure('NOT_AVAILABLE', 'The language server is not running.')
const tooLarge = () => failure('TOO_LARGE', 'The file is too large for language services.')

const LANGUAGE_IDS: Readonly<Record<(typeof LANGUAGE_FILE_EXTENSIONS)[number], string>> = {
  '.ts': 'typescript',
  '.mts': 'typescript',
  '.cts': 'typescript',
  '.tsx': 'typescriptreact',
  '.js': 'javascript',
  '.mjs': 'javascript',
  '.cjs': 'javascript',
  '.jsx': 'javascriptreact',
}

function languageIdOf(path: WorkspacePath): string | null {
  const extension = extname(path).toLowerCase()
  const known = LANGUAGE_FILE_EXTENSIONS.find((candidate) => candidate === extension)
  return known ? LANGUAGE_IDS[known] : null
}

function initializeParams(rootUri: string, tsserver: string): object {
  return {
    processId: process.pid,
    rootUri,
    workspaceFolders: [{ uri: rootUri, name: 'workspace' }],
    capabilities: {
      textDocument: {
        publishDiagnostics: { versionSupport: true },
        completion: {
          completionItem: {
            snippetSupport: false,
            insertReplaceSupport: false,
            labelDetailsSupport: false,
          },
        },
        definition: { linkSupport: true },
        hover: { contentFormat: ['markdown', 'plaintext'] },
      },
      workspace: {},
    },
    initializationOptions: {
      hostInfo: 'planetoide',
      locale: 'en',
      // No plugins and no type downloads: both would load or fetch code named by the project.
      plugins: [],
      disableAutomaticTypingAcquisition: true,
      maxTsServerMemory: 2048,
      preferences: {
        includeCompletionsForModuleExports: false,
        includeCompletionsForImportStatements: false,
      },
      tsserver: {
        path: tsserver,
        useSyntaxServer: 'never',
        logVerbosity: 'off',
        trace: 'off',
        useClientFileWatcher: false,
      },
    },
  }
}

function usesBundle(log: string | null, bundle: ServerBundle): boolean {
  const match = /Using Typescript version \(([^)]*)\) (\S+) from path "(.*)"/.exec(
    log?.slice(0, MAX_LOG_CHARS) ?? '',
  )
  const [, source, version, path] = match ?? []
  return (
    source === 'user-setting' &&
    version === bundle.typescriptVersion &&
    path !== undefined &&
    isSamePath(resolve(path), resolve(bundle.tsserver))
  )
}

export function createLanguageService(
  context: ToolContext<LanguageEventMap>,
  dependencies: LanguageDependencies,
): LanguageServiceDomain {
  const sessions = new Map<string, Session>()
  const restartDelayMs = dependencies.restartDelayMs ?? 1000
  const startTimeoutMs = dependencies.startTimeoutMs ?? 30_000
  const requestTimeoutMs = dependencies.requestTimeoutMs ?? LANGUAGE_LIMITS.requestTimeoutMs

  const isAlive = (session: Session): boolean =>
    !session.isDisposed && context.getWorkspace(session.workspace.id) !== null

  const sessionFor = (workspaceId: string): Session | null => {
    const workspace = context.getWorkspace(workspaceId)
    if (!workspace) return null
    let session = sessions.get(workspaceId)
    if (!session) {
      session = {
        workspace,
        documents: new Map(),
        queue: createSerialQueue(),
        state: { status: 'stopped', message: null },
        server: null,
        restarts: 0,
        restartTimer: null,
        isDisposed: false,
        isTrusted: false,
        isAsking: false,
      }
      sessions.set(workspaceId, session)
    }
    return session
  }

  const sanitizerFor = (session: Session, bundle: ServerBundle): Sanitize =>
    createSanitizer([
      { path: session.workspace.root, label: '.' },
      { path: resolve(bundle.tsserver, '..', '..'), label: 'typescript' },
    ])

  const setState = (
    session: Session,
    status: LanguageServerState['status'],
    text: string | null = null,
  ): void => {
    if (session.isDisposed) return
    const message = text === null ? null : localize(text)
    if (session.state.status === status && session.state.message === message) return
    session.state = { status, message }
    context.emit('language:state-change', { workspaceId: session.workspace.id, status, message })
  }

  const clearDiagnostics = (session: Session, path: WorkspacePath): void => {
    context.emit('language:diagnostics', {
      workspaceId: session.workspace.id,
      path,
      version: null,
      diagnostics: [],
    })
  }

  const stopServer = (session: Session): void => {
    if (session.restartTimer) clearTimeout(session.restartTimer)
    session.restartTimer = null
    const server = session.server
    if (!server) return
    session.server = null
    server.rpc.dispose()
    server.process.kill()
  }

  const fail = (session: Session, message: string): void => {
    stopServer(session)
    for (const document of session.documents.values()) clearDiagnostics(session, document.path)
    setState(session, 'failed', message)
  }

  const crashed = (session: Session, server: RunningServer): void => {
    if (session.server !== server || session.isDisposed) return
    if (session.restarts >= LANGUAGE_LIMITS.restarts) {
      fail(session, GAVE_UP)
      return
    }
    stopServer(session)
    for (const document of session.documents.values()) clearDiagnostics(session, document.path)
    session.restarts += 1
    setState(session, 'starting')
    session.restartTimer = setTimeout(() => {
      session.restartTimer = null
      start(session)
    }, restartDelayMs)
  }

  const didOpen = (session: Session, server: RunningServer, document: OpenDocument): void => {
    server.rpc.notify('textDocument/didOpen', {
      textDocument: {
        uri: toFileUri(session.workspace.root, document.path),
        languageId: document.languageId,
        version: document.version,
        text: document.content,
      },
    })
  }

  const didClose = (session: Session, server: RunningServer, document: OpenDocument): void => {
    server.rpc.notify('textDocument/didClose', {
      textDocument: { uri: toFileUri(session.workspace.root, document.path) },
    })
  }

  const receive = (session: Session, method: string, params: unknown): void => {
    const server = session.server
    if (!server || !isRecord(params)) return
    if (method === 'window/logMessage') {
      const { message } = params
      if (typeof message === 'string' && message.startsWith('Using Typescript version')) {
        server.typescriptLog = message
      }
      return
    }
    if (method !== 'textDocument/publishDiagnostics' || typeof params.uri !== 'string') return
    const path = fromFileUri(session.workspace.guard, params.uri)
    if (path === null) return
    const document = session.documents.get(comparablePath(path))
    if (!document || !isAlive(session)) return
    context.emit('language:diagnostics', {
      workspaceId: session.workspace.id,
      path: document.path,
      version: typeof params.version === 'number' ? params.version : null,
      diagnostics: translateDiagnostics(
        document.path,
        params.diagnostics,
        sanitizerFor(session, server.bundle),
      ),
    })
  }

  const initialize = async (session: Session, server: RunningServer): Promise<void> => {
    try {
      const rootUri = toFileUri(session.workspace.root, '')
      await server.rpc.request(
        'initialize',
        initializeParams(rootUri, server.bundle.tsserver),
        startTimeoutMs,
      )
    } catch {
      crashed(session, server)
      return
    }
    if (session.server !== server) return
    if (!usesBundle(server.typescriptLog, server.bundle)) {
      fail(session, WRONG_TYPESCRIPT)
      return
    }
    server.rpc.notify('initialized', {})
    server.isReady = true
    for (const document of session.documents.values()) didOpen(session, server, document)
    setState(session, 'ready')
  }

  /** One question per folder at a time; a refusal stays until the user restarts. */
  const askTrust = async (session: Session): Promise<void> => {
    if (session.isAsking) return
    session.isAsking = true
    let answer: number | null = null
    try {
      answer = await context.confirm(TRUST_QUESTION)
    } catch {
      // No answer is no trust.
    } finally {
      session.isAsking = false
    }
    if (!isAlive(session)) return
    if (answer !== TRUST_ANSWER) {
      setState(session, 'failed', UNTRUSTED_MESSAGE)
      return
    }
    session.isTrusted = true
    start(session)
  }

  /** Does nothing while a server runs, a restart is scheduled or after giving up. */
  function start(session: Session): void {
    if (session.server || session.restartTimer || session.isDisposed) return
    if (session.state.status === 'failed') return
    if (!session.isTrusted) {
      void askTrust(session)
      return
    }
    setState(session, 'starting')
    const bundle = dependencies.findBundle()
    if (!bundle) {
      fail(session, MISSING_BUNDLE)
      return
    }
    let server: RunningServer
    try {
      const child = dependencies.launch(bundle)
      server = {
        process: child,
        rpc: createRpcConnection({
          input: child.input,
          output: child.output,
          onNotification: (method, params) => receive(session, method, params),
          onFatal: () => crashed(session, server),
        }),
        bundle,
        isReady: false,
        typescriptLog: null,
      }
    } catch {
      fail(session, 'The language server could not be started.')
      return
    }
    session.server = server
    server.process.onExit(() => crashed(session, server))
    if (session.server === server) void initialize(session, server)
  }

  const forget = (session: Session, document: OpenDocument): void => {
    session.documents.delete(comparablePath(document.path))
    if (session.server?.isReady) didClose(session, session.server, document)
    clearDiagnostics(session, document.path)
  }

  const openDocument = (workspaceId: string, request: LanguageDocument) => {
    const session = sessionFor(workspaceId)
    if (!session) return stale()
    return session.queue(async (): Promise<OperationResult> => {
      const languageId = languageIdOf(request.path)
      if (languageId === null) {
        return failure('UNSUPPORTED_CONTENT', 'Language services do not support this file type.')
      }
      const key = comparablePath(request.path)
      const existing = session.documents.get(key)
      if (request.content.length > LANGUAGE_LIMITS.documentChars) {
        if (existing) forget(session, existing)
        return tooLarge()
      }
      if (!existing && session.documents.size >= LANGUAGE_LIMITS.openDocuments) {
        return failure('NOT_AVAILABLE', 'Too many documents are open for language services.')
      }
      try {
        const resolved = await resolveExisting(session.workspace.guard, request.path)
        if (!resolved.ok) return resolved
      } catch {
        return failure('NOT_FOUND', 'The file was not found.')
      }
      if (!isAlive(session)) return stale()
      const document: OpenDocument = {
        path: request.path,
        languageId,
        version: request.version,
        content: request.content,
      }
      const server = session.server?.isReady ? session.server : null
      const previous = session.documents.get(key)
      if (server && previous) didClose(session, server, previous)
      session.documents.set(key, document)
      if (server) didOpen(session, server, document)
      else start(session)
      return success()
    })
  }

  const changeDocument = (workspaceId: string, request: LanguageDocument) => {
    const session = sessionFor(workspaceId)
    if (!session) return stale()
    return session.queue(async (): Promise<OperationResult> => {
      const document = session.documents.get(comparablePath(request.path))
      if (!document) return notOpen()
      if (request.version <= document.version) return outdated()
      if (request.content.length > LANGUAGE_LIMITS.documentChars) {
        forget(session, document)
        return tooLarge()
      }
      document.version = request.version
      document.content = request.content
      if (session.server?.isReady) {
        session.server.rpc.notify('textDocument/didChange', {
          textDocument: {
            uri: toFileUri(session.workspace.root, document.path),
            version: document.version,
          },
          contentChanges: [{ text: document.content }],
        })
      }
      return success()
    })
  }

  const closeDocument = (workspaceId: string, path: WorkspacePath) => {
    const session = sessionFor(workspaceId)
    if (!session) return stale()
    return session.queue(async (): Promise<OperationResult> => {
      const document = session.documents.get(comparablePath(path))
      if (!document) return notOpen()
      forget(session, document)
      return success()
    })
  }

  /** Sends one request about an open, current document and translates the answer. */
  const ask = async <T>(
    workspaceId: string,
    path: WorkspacePath,
    version: number,
    method: string,
    params: object,
    translate: (
      result: unknown,
      session: Session,
      document: OpenDocument,
      bundle: ServerBundle,
    ) => T,
  ): Promise<OperationResult<T>> => {
    const session = sessionFor(workspaceId)
    if (!session) return stale()
    await session.queue(async () => undefined)
    const document = session.documents.get(comparablePath(path))
    if (!document) return notOpen()
    if (document.version !== version) return outdated()
    const server = session.server
    if (!server?.isReady) return notRunning()
    let result: unknown
    try {
      result = await server.rpc.request(
        method,
        { textDocument: { uri: toFileUri(session.workspace.root, document.path) }, ...params },
        requestTimeoutMs,
      )
    } catch (error) {
      if (!isAlive(session)) return stale()
      if (error instanceof RpcError && error.kind === 'response') {
        return failure('INTERNAL', 'The language server could not complete the request.')
      }
      return error instanceof RpcError && error.kind === 'timeout'
        ? failure('NOT_AVAILABLE', 'The language server did not answer in time.')
        : notRunning()
    }
    if (!isAlive(session)) return stale()
    const current = session.documents.get(comparablePath(path))
    if (current !== document || document.version !== version) return outdated()
    return success(translate(result, session, document, server.bundle))
  }

  const lspPosition = ({ position }: LanguagePositionRequest) => ({
    line: position.line - 1,
    character: position.column - 1,
  })

  const handlers: ToolHandlers<LanguageInvokeMap> = {
    'language:get-state': (workspaceId) => {
      if (!context.getWorkspace(workspaceId)) return stale()
      return success(sessions.get(workspaceId)?.state ?? { status: 'stopped', message: null })
    },
    'language:open-document': openDocument,
    'language:change-document': changeDocument,
    'language:close-document': closeDocument,
    'language:hover': (workspaceId, request) =>
      ask(
        workspaceId,
        request.path,
        request.version,
        'textDocument/hover',
        { position: lspPosition(request) },
        (result, session, _document, bundle) =>
          translateHover(result, sanitizerFor(session, bundle)),
      ),
    'language:complete': (workspaceId, request) =>
      ask(
        workspaceId,
        request.path,
        request.version,
        'textDocument/completion',
        { position: lspPosition(request) },
        (result, session, document, bundle) =>
          translateCompletion(
            result,
            wordBefore(document.content, request.position.line, request.position.column),
            sanitizerFor(session, bundle),
          ),
      ),
    'language:get-definition': (workspaceId, request) =>
      ask(
        workspaceId,
        request.path,
        request.version,
        'textDocument/definition',
        { position: lspPosition(request) },
        (result, session) => {
          const locations: LanguageLocation[] = []
          let outsideWorkspace = 0
          for (const { uri, range } of translateLocations(result)) {
            const path = fromFileUri(session.workspace.guard, uri)
            if (path === null) outsideWorkspace += 1
            else if (locations.length < LANGUAGE_LIMITS.locations) locations.push({ path, range })
          }
          return { locations, outsideWorkspace }
        },
      ),
    'language:format': (workspaceId, request) =>
      ask(
        workspaceId,
        request.path,
        request.version,
        'textDocument/formatting',
        { options: { tabSize: request.tabSize, insertSpaces: request.insertSpaces } },
        (result) => translateEdits(result),
      ),
    'language:restart': (workspaceId) => {
      const session = sessionFor(workspaceId)
      if (!session) return stale()
      if (session.state.status === 'failed' || session.state.status === 'stopped') {
        stopServer(session)
        session.restarts = 0
        session.state = { status: 'stopped', message: null }
        start(session)
      }
      return success()
    },
  }

  return {
    handlers,
    onWorkspaceClosed(workspaceId) {
      const session = sessions.get(workspaceId)
      if (!session) return
      sessions.delete(workspaceId)
      session.isDisposed = true
      stopServer(session)
    },
    onFilesChanged(change) {
      if (change.type !== 'changed') return
      const session = sessions.get(change.workspaceId)
      if (!session?.server?.isReady) return
      const changes = change.paths
        .filter((path) => isWorkspacePath(path))
        .map((path) => ({ uri: toFileUri(session.workspace.root, path), type: 2 }))
      if (changes.length > 0) {
        session.server.rpc.notify('workspace/didChangeWatchedFiles', { changes })
      }
    },
  }
}
