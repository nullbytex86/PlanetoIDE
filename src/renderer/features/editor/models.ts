/**
 * One Monaco model per open document of the open project. Models live outside React, so content,
 * undo history and view state survive tab switches and remounts. A model is disposed when its
 * document closes or is renamed, and when the project changes.
 */
import type { EditorDocument } from '@shared/types'
import { useWorkspaceStore } from '../../state/workspaceStore'
import { modelKey, syncAction, textReplacement } from './modelSync'
import { monaco } from './monacoSetup'

export interface ModelEntry {
  readonly model: monaco.editor.ITextModel
  viewState: monaco.editor.ICodeEditorViewState | null
  readonly projectId: string
  /** The document as the model last saw it. */
  document: EditorDocument
  /** The model is telling the store about its own change. */
  isReporting: boolean
  /** A change from the store is being written into the model. */
  isApplying: boolean
}

const entries = new Map<string, ModelEntry>()

export const findModelEntry = (key: string): ModelEntry | undefined => entries.get(key)

export function modelEntryFor(
  projectId: string,
  document: EditorDocument,
  tabSize: number,
): ModelEntry {
  const key = modelKey(projectId, document.path)
  const existing = entries.get(key)
  if (existing) return existing

  const uri = monaco.Uri.from({ scheme: 'file', path: `/${document.path}` })
  // A model can outlive this registry when the module is hot-reloaded.
  monaco.editor.getModel(uri)?.dispose()
  const model = monaco.editor.createModel(document.content, document.languageId, uri)
  model.setEOL(monaco.editor.EndOfLineSequence.LF)
  model.updateOptions({ tabSize, indentSize: tabSize, insertSpaces: true })
  const entry: ModelEntry = {
    model,
    viewState: null,
    projectId,
    document,
    isReporting: false,
    isApplying: false,
  }
  model.onDidChangeContent(() => {
    if (entry.isApplying) return
    entry.isReporting = true
    try {
      useWorkspaceStore.getState().updateContent(entry.document.path, model.getValue())
    } finally {
      entry.isReporting = false
    }
  })
  entries.set(key, entry)
  return entry
}

export function setTabSize(tabSize: number): void {
  for (const { model } of entries.values()) model.updateOptions({ tabSize, indentSize: tabSize })
}

/** Applied as an edit, so that a change from outside the editor can be undone. */
function applyContent(entry: ModelEntry, content: string): void {
  const { model } = entry
  const replacement = textReplacement(model.getValue(), content)
  if (!replacement) return
  const range = monaco.Range.fromPositions(
    model.getPositionAt(replacement.start),
    model.getPositionAt(replacement.end),
  )
  entry.isApplying = true
  try {
    model.pushStackElement()
    model.pushEditOperations([], [{ range, text: replacement.text }], () => null)
    model.pushStackElement()
  } finally {
    entry.isApplying = false
  }
}

useWorkspaceStore.subscribe((state, previous) => {
  if (state.openDocuments === previous.openDocuments && state.project === previous.project) return
  // Read afresh: a listener before this one may already have changed the store again.
  const { project, openDocuments } = useWorkspaceStore.getState()
  const byPath = new Map(openDocuments.map((document) => [document.path, document]))
  for (const [key, entry] of entries) {
    const next = entry.projectId === project?.id ? byPath.get(entry.document.path) : undefined
    const action = syncAction(entry.document, next, entry.isReporting)
    if (action === 'dispose') {
      entries.delete(key)
      entry.model.dispose()
    } else if (next && action !== 'skip') {
      entry.document = next
      if (action === 'apply') applyContent(entry, next.content)
    }
  }
})
