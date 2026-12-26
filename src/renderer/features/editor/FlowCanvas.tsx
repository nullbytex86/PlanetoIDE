import type { WorkspacePath } from '@shared/types'
import { FileCode } from 'lucide-react'
import { lazy, Suspense, useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { cx } from '../../components/ui/cx'
import { EmptyState } from '../../components/ui/EmptyState'
import { useDiffStore } from '../../state/diffStore'
import { useWorkspaceStore } from '../../state/workspaceStore'
import { Breadcrumbs } from './Breadcrumbs'
import { CloseDialog } from './CloseDialog'
import { isDocumentCommand, type DocumentCommand } from './commandReceiver'
import { ConflictDialog } from './ConflictDialog'
import { DiffView } from './DiffView'
import { DocumentNotices } from './DocumentNotices'
import { EDITOR_PANEL_ID, editorTabId, EditorTabs } from './EditorTabs'
import { closeAction, hasExternalChange } from './saveLogic'
import { SaveMessage } from './SaveMessage'
import { useDocumentSaving, type DocumentRef } from './useDocumentSaving'
import { useEditorCommands } from './useEditorCommands'
import { isDialogOpen, useSaveShortcuts } from './useSaveShortcuts'
import { tr } from '../../i18n/tr'
import { hasPrimaryModifier } from '../../platform'

// Monaco is large: it is fetched after the shell has rendered.
const MonacoEditor = lazy(() => import('./MonacoEditor'))

/** The "Flow Canvas": file tabs, breadcrumbs and the Monaco editor. */
export function FlowCanvas() {
  const status = useWorkspaceStore((state) => state.status)
  const errorMessage = useWorkspaceStore((state) => state.errorMessage)
  const projectId = useWorkspaceStore((state) => state.project?.id ?? '')
  const projectName = useWorkspaceStore((state) => state.project?.name ?? null)
  const documents = useWorkspaceStore((state) => state.openDocuments)
  const activePath = useWorkspaceStore((state) => state.activeDocumentPath)
  const savingPaths = useWorkspaceStore((state) => state.savingPaths)
  const setActive = useWorkspaceStore((state) => state.setActiveDocument)
  const closeDocument = useWorkspaceStore((state) => state.closeDocument)
  const diff = useDiffStore((state) => state.diff)
  const closeDiff = useDiffStore((state) => state.closeDiff)

  const rootRef = useRef<HTMLDivElement>(null)
  const restoreFocus = useRef(false)
  const [pendingClose, setPendingClose] = useState<DocumentRef | null>(null)
  const [dampingAvailable, setDampingAvailable] = useState(false)
  const [dampingRequest, setDampingRequest] = useState(0)
  const saving = useDocumentSaving()
  useSaveShortcuts(saving.save, saving.saveAll)

  const find = (ref: DocumentRef | null) =>
    ref?.projectId === projectId
      ? documents.find((document) => document.path === ref.path)
      : undefined
  const active = documents.find((document) => document.path === activePath)
  const pending = find(pendingClose)
  const conflicting = find(saving.conflict)
  const conflict = conflicting && hasExternalChange(conflicting) ? conflicting : undefined
  const isSaving = active !== undefined && savingPaths.includes(active.path)

  const close = (path: WorkspacePath) => {
    restoreFocus.current = true
    setPendingClose(null)
    saving.dismissConflict()
    closeDocument(path)
  }
  const requestClose = (path: WorkspacePath) => {
    const target = documents.find((document) => document.path === path)
    if (!target) return
    const action = closeAction(target)
    if (action === 'close') close(path)
    else if (action === 'ask-deleted') saving.askAboutConflict(path)
    else setPendingClose({ projectId, path })
  }
  const saveAndClose = async (path: WorkspacePath) => {
    setPendingClose(null)
    if (!(await saving.save(path))) return
    // Edits made while the file was being written keep the tab open.
    const saved = useWorkspaceStore
      .getState()
      .openDocuments.find((document) => document.path === path)
    if (saved && !saved.isDirty) close(path)
  }

  // Also for the tab of the active file, which changes nothing the diff store can see.
  const select = (path: WorkspacePath) => {
    closeDiff()
    setActive(path)
  }

  const focusTab = () =>
    rootRef.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]') ??
    rootRef.current

  // The same actions as the keyboard shortcuts, sent by the menu and the palette.
  useEditorCommands(isDocumentCommand, (command: DocumentCommand) => {
    if (isDialogOpen()) return
    if (command === 'saveAll') void saving.saveAll()
    else if (command === 'closeActive' && diff) closeDiff()
    else if (!active) return
    else if (command === 'save') void saving.save(active.path)
    else if (command === 'saveAs') void saving.saveAs(active.path)
    else requestClose(active.path)
  })

  // Focus would otherwise be lost together with the closed tab.
  useEffect(() => {
    if (!restoreFocus.current) return
    restoreFocus.current = false
    const root = rootRef.current
    const tab = root?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')
    ;(tab ?? root)?.focus()
  }, [documents])

  const handleKeyDown = (event: KeyboardEvent) => {
    if (!hasPrimaryModifier(event) || event.altKey || event.shiftKey) return
    // Dialogs are portalled, but their events still travel through here.
    if (isDialogOpen()) return
    // The diff is in front: Ctrl+W closes it, not the file underneath.
    if (diff && event.code === 'KeyW') {
      event.preventDefault()
      if (!event.repeat) closeDiff()
      return
    }
    if (!active) return
    if (event.code === 'KeyW') {
      event.preventDefault()
      if (!event.repeat) requestClose(active.path)
    } else if (event.code === 'PageUp' || event.code === 'PageDown') {
      const offset = event.code === 'PageUp' ? -1 : 1
      const index = documents.indexOf(active)
      const next = documents[(index + offset + documents.length) % documents.length]
      if (!next) return
      event.preventDefault()
      event.stopPropagation()
      setActive(next.path)
    }
  }

  return (
    <div
      ref={rootRef}
      tabIndex={-1}
      onKeyDownCapture={handleKeyDown}
      className="bg-editor flex h-full min-h-0 flex-col outline-none"
    >
      {active && (
        <EditorTabs
          documents={documents}
          activePath={activePath}
          onSelect={select}
          onClose={requestClose}
        />
      )}

      <div className="relative flex min-h-0 flex-1 flex-col">
        {/* Hidden, not unmounted, behind a diff: the editor keeps its state. */}
        <div
          className={cx('flex min-h-0 flex-1 flex-col', diff && 'invisible isolate')}
          inert={diff !== null}
        >
          {active && (
            <>
              <Breadcrumbs
                projectName={projectName}
                document={active}
                onFocusDamping={
                  dampingAvailable ? () => setDampingRequest((request) => request + 1) : null
                }
              />
              <DocumentNotices
                document={active}
                isSaving={isSaving}
                onReload={() => void saving.reload(active.path)}
                onOverwrite={() => void saving.overwrite(active.path)}
                onClose={() => requestClose(active.path)}
              />
            </>
          )}

          <div
            id={EDITOR_PANEL_ID}
            role={active ? 'tabpanel' : undefined}
            aria-labelledby={active ? editorTabId(active.path) : undefined}
            className="relative min-h-0 flex-1"
          >
            {/* Stays mounted without documents, so that reopening is instant. */}
            <div className={cx('absolute inset-0', !active && 'invisible')}>
              <Suspense fallback={<Loading />}>
                <MonacoEditor
                  dampingRequest={dampingRequest}
                  onDampingAvailable={setDampingAvailable}
                />
              </Suspense>
            </div>
            {!active && (
              <div className="absolute inset-0">
                {status === 'error' ? (
                  <EmptyState
                    icon={FileCode}
                    title={tr('The project could not be loaded')}
                    description={errorMessage ?? tr('Unknown error.')}
                  />
                ) : status === 'ready' ? (
                  <EmptyState
                    icon={FileCode}
                    title={tr('No file open')}
                    description={tr('Open a file from the Files list to start editing.')}
                  />
                ) : (
                  <Loading />
                )}
              </div>
            )}
          </div>
        </div>
        {diff && <DiffView key={diff.id} diff={diff} fallbackFocus={focusTab} />}
      </div>

      <SaveMessage
        message={
          saving.message ??
          (isSaving ? { kind: 'status', text: tr('Saving {0}…', active.name) } : null)
        }
        onDismiss={saving.dismissMessage}
      />

      {pending ? (
        <CloseDialog
          document={pending}
          onCancel={() => setPendingClose(null)}
          onDiscard={() => close(pending.path)}
          onSave={() => void saveAndClose(pending.path)}
        />
      ) : (
        conflict && (
          <ConflictDialog
            // A later conflict is a new question, with the focus on Cancel again.
            key={`${conflict.path}:${conflict.disk?.diskVersion ?? 'deleted'}`}
            document={conflict}
            onCancel={saving.dismissConflict}
            onReload={() => void saving.reload(conflict.path)}
            onOverwrite={() => void saving.overwrite(conflict.path)}
            onClose={() => close(conflict.path)}
          />
        )
      )}
    </div>
  )
}

function Loading() {
  return (
    <p
      role="status"
      className="text-label text-fg-secondary flex h-full items-center justify-center"
    >
      {tr('Loading editor…')}
    </p>
  )
}
