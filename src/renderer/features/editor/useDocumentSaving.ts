/** Save, save all, overwrite and reload, with the messages and conflict question they lead to. */
import type { WorkspacePath } from '@shared/types'
import { useCallback, useEffect, useState } from 'react'
import { useWorkspaceStore } from '../../state/workspaceStore'
import { hasExternalChange, saveAllFailure, saveOutcome } from './saveLogic'
import type { Message } from './SaveMessage'
import { tr } from '../../i18n/tr'

/** A document of one particular project: stale once another folder is open. */
export interface DocumentRef {
  readonly projectId: string
  readonly path: WorkspacePath
}

const STATUS_MS = 4000

const currentProjectId = (): string => useWorkspaceStore.getState().project?.id ?? ''
const findDocument = (path: WorkspacePath) =>
  useWorkspaceStore.getState().openDocuments.find((document) => document.path === path)
const nameOf = (path: WorkspacePath): string => path.slice(path.lastIndexOf('/') + 1)

export function useDocumentSaving() {
  const projectId = useWorkspaceStore((state) => state.project?.id ?? '')
  const [stored, setStored] = useState<(Message & { readonly projectId: string }) | null>(null)
  const [conflict, setConflict] = useState<DocumentRef | null>(null)

  useEffect(() => {
    if (stored?.kind !== 'status') return
    const timer = window.setTimeout(() => setStored(null), STATUS_MS)
    return () => window.clearTimeout(timer)
  }, [stored])

  const report = useCallback((kind: Message['kind'], text: string) => {
    setStored({ kind, text, projectId: currentProjectId() })
  }, [])
  const dismissMessage = useCallback(() => setStored(null), [])
  const dismissConflict = useCallback(() => setConflict(null), [])

  const askAboutConflict = useCallback((path: WorkspacePath) => {
    useWorkspaceStore.getState().setActiveDocument(path)
    setStored(null)
    setConflict({ projectId: currentProjectId(), path })
  }, [])

  /** Resolves to `true` only when the file was saved. */
  const write = useCallback(
    async (path: WorkspacePath, mode: 'save' | 'overwrite'): Promise<boolean> => {
      const store = useWorkspaceStore.getState()
      const startedIn = currentProjectId()
      setConflict(null)
      setStored(null)
      const result = await (mode === 'save'
        ? store.saveDocument(path)
        : store.overwriteDocument(path))
      if (currentProjectId() !== startedIn) return false
      const outcome = saveOutcome(nameOf(path), result)
      if (outcome.kind === 'saved') report('status', tr('Saved {0}.', nameOf(path)))
      else if (outcome.kind === 'conflict') askAboutConflict(path)
      else if (outcome.kind === 'failed') report('error', outcome.message)
      return outcome.kind === 'saved'
    },
    [askAboutConflict, report],
  )
  const save = useCallback((path: WorkspacePath) => write(path, 'save'), [write])
  const overwrite = useCallback((path: WorkspacePath) => write(path, 'overwrite'), [write])

  /** The store asks for the target and writes it; refusals and failures are reported there. */
  const saveAs = useCallback(
    async (path: WorkspacePath) => {
      const { project, activeDocumentPath: before, saveDocumentAs } = useWorkspaceStore.getState()
      setConflict(null)
      setStored(null)
      if (project?.source !== 'live') {
        report('error', tr('The demo project is not saved.'))
        return
      }
      await saveDocumentAs(path)
      if (currentProjectId() !== project.id) return
      // A saved copy is opened; after a cancelled dialog or a failure nothing else becomes active.
      const { activeDocumentPath: target } = useWorkspaceStore.getState()
      if (target === null || target === before || target === path) return
      if (findDocument(target)?.isDirty === false)
        report('status', tr('Saved {0}.', nameOf(target)))
    },
    [report],
  )

  const saveAll = useCallback(async () => {
    const { project, openDocuments, saveAll: saveEverything } = useWorkspaceStore.getState()
    setConflict(null)
    setStored(null)
    if (project?.source !== 'live') {
      report('error', tr('The demo project is not saved.'))
      return
    }
    const hadChanges = openDocuments.some((document) => document.isDirty)
    const { unsaved } = await saveEverything()
    if (currentProjectId() !== project.id) return
    if (unsaved.length === 0) {
      report('status', hadChanges ? tr('All files saved.') : tr('No unsaved files.'))
      return
    }
    const conflicting = unsaved.find((path) => {
      const document = findDocument(path)
      return document !== undefined && hasExternalChange(document)
    })
    if (conflicting !== undefined) askAboutConflict(conflicting)
    report('error', saveAllFailure(unsaved))
  }, [askAboutConflict, report])

  const reload = useCallback(
    async (path: WorkspacePath) => {
      const startedIn = currentProjectId()
      setConflict(null)
      setStored(null)
      const result = await useWorkspaceStore.getState().reloadDocument(path)
      if (currentProjectId() !== startedIn) return
      if (result.ok) report('status', tr('Reloaded {0} from disk.', nameOf(path)))
      else if (result.error.code !== 'CANCELLED' && result.error.code !== 'STALE_WORKSPACE') {
        report('error', tr('Could not reload {0}. {1}', nameOf(path), result.error.message))
      }
    },
    [report],
  )

  return {
    message: stored?.projectId === projectId ? stored : null,
    conflict,
    askAboutConflict,
    save,
    saveAs,
    saveAll,
    overwrite,
    reload,
    dismissMessage,
    dismissConflict,
  }
}
