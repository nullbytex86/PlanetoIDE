/**
 * Language services of a live folder inside Monaco: document sync, hover, completion, definition,
 * formatting and markers, answered by the language server in the main process. The demo project
 * and a folder that is not trusted use Monaco's built-in TypeScript service. Diff models
 * (`planeto-diff:`) are ignored.
 */
import type { LanguageCompletionItem } from '@shared/language'
import type { Diagnostic, DiagnosticSeverity, TextRange, WorkspacePath } from '@shared/types'
import type * as Monaco from 'monaco-editor/editor/editor.api'
import {
  javascriptDefaults,
  typescriptDefaults,
} from 'monaco-editor/languages/features/typescript/register'
import { planeto } from '../../../services/planeto'
import { useLanguageStore } from '../../../state/languageStore'
import { useWorkspaceStore } from '../../../state/workspaceStore'
import { builtInMode, type BuiltInMode, gateBuiltInProviders } from './builtInGate'
import { createDocumentSync, type DocumentSync } from './documentSync'
import { tr } from '../../../i18n/tr'

const LANGUAGES = ['typescript', 'javascript'] as const
const MARKER_OWNER = 'planeto-language'
const OUTSIDE_NOTICE = tr('The definition is outside the open folder.')

let sync: { readonly workspaceId: string; readonly documents: DocumentSync } | null = null
let isInstalled = false

const isLive = (): boolean => useLanguageStore.getState().workspaceId !== null

export const currentMode = (): BuiltInMode =>
  builtInMode(isLive(), useLanguageStore.getState().message)

/** Models of workspace documents are `file:///<path>`. */
function pathOf(uri: Monaco.Uri): WorkspacePath | null {
  return uri.scheme === 'file' ? uri.path.slice(1) : null
}

function toMonacoRange({ start, end }: TextRange): Monaco.IRange {
  return {
    startLineNumber: start.line,
    startColumn: start.column,
    endLineNumber: end.line,
    endColumn: end.column,
  }
}

interface Prepared {
  readonly api: NonNullable<typeof planeto.language>
  readonly workspaceId: string
  readonly path: WorkspacePath
  readonly version: number
  /** False once the text, the folder or the request is gone: the answer must be dropped. */
  readonly isCurrent: () => boolean
}

async function prepare(
  model: Monaco.editor.ITextModel,
  token: Monaco.CancellationToken,
  // Completion outlives typing: Monaco filters by the longer word and cancels when it cannot.
  { allowTyping = false } = {},
): Promise<Prepared | null> {
  const api = planeto.language
  const active = sync
  const path = pathOf(model.uri)
  if (!api || !active || path === null) return null
  const modelVersion = model.getVersionId()
  const isCurrent = () =>
    sync === active &&
    !token.isCancellationRequested &&
    !model.isDisposed() &&
    (allowTyping || model.getVersionId() === modelVersion)
  const version = await active.documents.flush(path)
  if (version === null || !isCurrent()) return null
  return { api, workspaceId: active.workspaceId, path, version, isCurrent }
}

function registerProviders(monaco: typeof Monaco): void {
  const kinds: Readonly<
    Record<LanguageCompletionItem['kind'], Monaco.languages.CompletionItemKind>
  > = {
    class: monaco.languages.CompletionItemKind.Class,
    constant: monaco.languages.CompletionItemKind.Constant,
    enum: monaco.languages.CompletionItemKind.Enum,
    'enum-member': monaco.languages.CompletionItemKind.EnumMember,
    field: monaco.languages.CompletionItemKind.Field,
    file: monaco.languages.CompletionItemKind.File,
    folder: monaco.languages.CompletionItemKind.Folder,
    function: monaco.languages.CompletionItemKind.Function,
    interface: monaco.languages.CompletionItemKind.Interface,
    keyword: monaco.languages.CompletionItemKind.Keyword,
    method: monaco.languages.CompletionItemKind.Method,
    module: monaco.languages.CompletionItemKind.Module,
    property: monaco.languages.CompletionItemKind.Property,
    text: monaco.languages.CompletionItemKind.Text,
    'type-parameter': monaco.languages.CompletionItemKind.TypeParameter,
    variable: monaco.languages.CompletionItemKind.Variable,
  }

  for (const language of LANGUAGES) {
    monaco.languages.registerHoverProvider(language, {
      async provideHover(model, position, token) {
        const request = await prepare(model, token)
        if (!request) return null
        const result = await request.api.hover(request.workspaceId, {
          path: request.path,
          version: request.version,
          position: { line: position.lineNumber, column: position.column },
        })
        if (!result.ok || !result.value || !request.isCurrent()) return null
        const { markdown, range } = result.value
        return {
          contents: [{ value: markdown, isTrusted: false, supportHtml: false }],
          ...(range ? { range: toMonacoRange(range) } : {}),
        }
      },
    })

    monaco.languages.registerCompletionItemProvider(language, {
      triggerCharacters: ['.', '"', "'", '/', '<'],
      async provideCompletionItems(model, position, _context, token) {
        const request = await prepare(model, token, { allowTyping: true })
        if (!request) return { suggestions: [] }
        const result = await request.api.complete(request.workspaceId, {
          path: request.path,
          version: request.version,
          position: { line: position.lineNumber, column: position.column },
        })
        // `incomplete`: ask again on the next keystroke, for example after an outdated answer.
        if (!result.ok || !request.isCurrent()) return { suggestions: [], incomplete: true }
        const word = model.getWordUntilPosition(position)
        const wordRange = {
          startLineNumber: position.lineNumber,
          startColumn: word.startColumn,
          endLineNumber: position.lineNumber,
          endColumn: position.column,
        }
        return {
          incomplete: result.value.isIncomplete,
          suggestions: result.value.items.map((item) => ({
            label: item.label,
            kind: kinds[item.kind],
            insertText: item.insertText,
            range: item.range ? toMonacoRange(item.range) : wordRange,
            ...(item.detail === null ? {} : { detail: item.detail }),
            ...(item.sortText === null ? {} : { sortText: item.sortText }),
            ...(item.filterText === null ? {} : { filterText: item.filterText }),
          })),
        }
      },
    })

    monaco.languages.registerDefinitionProvider(language, {
      async provideDefinition(model, position, token) {
        const request = await prepare(model, token)
        if (!request) return null
        const result = await request.api.getDefinition(request.workspaceId, {
          path: request.path,
          version: request.version,
          position: { line: position.lineNumber, column: position.column },
        })
        if (!result.ok || !request.isCurrent()) return null
        const { locations, outsideWorkspace } = result.value
        if (locations.length === 0 && outsideWorkspace > 0) {
          useLanguageStore.getState().showNotice(OUTSIDE_NOTICE)
        }
        const found = locations.map(({ path, range }) => ({
          uri: monaco.Uri.from({ scheme: 'file', path: `/${path}` }),
          range: toMonacoRange(range),
        }))
        // A list to choose from needs a model per file; a single target can be opened on demand.
        const hasModels = found.every(({ uri }) => monaco.editor.getModel(uri) !== null)
        return hasModels ? found : found.slice(0, 1)
      },
    })

    monaco.languages.registerDocumentFormattingEditProvider(language, {
      displayName: 'PlanetoIDE',
      async provideDocumentFormattingEdits(model, options, token) {
        const request = await prepare(model, token)
        if (!request) return []
        const result = await request.api.format(request.workspaceId, {
          path: request.path,
          version: request.version,
          tabSize: options.tabSize,
          insertSpaces: options.insertSpaces,
        })
        if (!request.isCurrent()) return []
        if (!result.ok) {
          useLanguageStore.getState().showNotice(result.error.message)
          return []
        }
        return result.value.map(({ range, newText }) => ({
          range: toMonacoRange(range),
          text: newText,
        }))
      },
    })
  }

  // Go to definition in another file goes through the workspace, which may have to read it.
  monaco.editor.registerEditorOpener({
    async openCodeEditor(_source, resource, selectionOrPosition) {
      const path = pathOf(resource)
      if (path === null || !isLive()) return false
      let start = { line: 1, column: 1 }
      let end = start
      if (selectionOrPosition && 'startLineNumber' in selectionOrPosition) {
        const { startLineNumber, startColumn, endLineNumber, endColumn } = selectionOrPosition
        start = { line: startLineNumber, column: startColumn }
        end = { line: endLineNumber, column: endColumn }
      } else if (selectionOrPosition) {
        start = { line: selectionOrPosition.lineNumber, column: selectionOrPosition.column }
        end = start
      }
      const opened = await useWorkspaceStore.getState().revealRange(path, { start, end })
      if (!opened.ok) useLanguageStore.getState().showNotice(opened.error.message)
      return true
    },
  })
}

function installMarkers(monaco: typeof Monaco): void {
  const severities: Readonly<Record<DiagnosticSeverity, Monaco.MarkerSeverity>> = {
    error: monaco.MarkerSeverity.Error,
    warning: monaco.MarkerSeverity.Warning,
    info: monaco.MarkerSeverity.Info,
    hint: monaco.MarkerSeverity.Hint,
  }
  const toMarker = (diagnostic: Diagnostic): Monaco.editor.IMarkerData => ({
    ...toMonacoRange(diagnostic.range),
    severity: severities[diagnostic.severity],
    message: diagnostic.message,
    source: diagnostic.origin,
  })
  const apply = (model: Monaco.editor.ITextModel): void => {
    const path = pathOf(model.uri)
    if (path === null) return
    const found = useLanguageStore.getState().diagnostics.get(path) ?? []
    monaco.editor.setModelMarkers(model, MARKER_OWNER, found.map(toMarker))
  }
  monaco.editor.onDidCreateModel(apply)
  useLanguageStore.subscribe((state, previous) => {
    if (state.diagnostics !== previous.diagnostics) monaco.editor.getModels().forEach(apply)
  })
}

/** Sets the diagnostics of the built-in service for the current project. */
function createBuiltInDiagnosticsSwitch(): (mode: BuiltInMode) => void {
  const services = [typescriptDefaults, javascriptDefaults].map((defaults) => ({
    defaults,
    options: defaults.getDiagnosticsOptions(),
  }))
  let applied: BuiltInMode = 'on'
  return (mode) => {
    if (mode === applied) return
    applied = mode
    for (const { defaults, options } of services) {
      defaults.setDiagnosticsOptions(
        mode === 'on'
          ? options
          : {
              ...options,
              noSemanticValidation: true,
              noSyntaxValidation: mode === 'off',
              noSuggestionDiagnostics: true,
            },
      )
    }
  }
}

/** Follows the live folder and its open documents. */
function followWorkspace(): void {
  const switchBuiltInDiagnostics = createBuiltInDiagnosticsSwitch()
  const follow = (): void => {
    const api = planeto.language
    const { workspaceId } = useLanguageStore.getState()
    if ((sync?.workspaceId ?? null) !== workspaceId) {
      sync?.documents.dispose()
      sync =
        api && workspaceId !== null
          ? { workspaceId, documents: createDocumentSync({ api, workspaceId }) }
          : null
    }
    switchBuiltInDiagnostics(currentMode())
    const { project, openDocuments } = useWorkspaceStore.getState()
    if (sync && project?.id === sync.workspaceId) sync.documents.update(openDocuments)
  }
  useLanguageStore.subscribe((state, previous) => {
    if (state.message !== previous.message) switchBuiltInDiagnostics(currentMode())
  })
  useWorkspaceStore.subscribe((state, previous) => {
    if (state.openDocuments !== previous.openDocuments || state.project !== previous.project) {
      follow()
    }
  })
  follow()
}

/** Called once, before the first model exists (`monacoSetup.ts`). */
export function installLiveLanguage(monaco: typeof Monaco): void {
  // Without the desktop bridge nothing is replaced.
  if (isInstalled || !planeto.language) return
  isInstalled = true
  registerProviders(monaco)
  // After ours: only what registers from now on, the built-in service, is gated.
  gateBuiltInProviders(monaco.languages, () => currentMode() === 'off')
  installMarkers(monaco)
  followWorkspace()
}
