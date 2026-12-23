/** The single Monaco instance; documents are swapped in as models. Loaded lazily. */
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { useDiffStore } from '../../state/diffStore'
import { useResolvedReducedMotion, useSettingsStore } from '../../state/settingsStore'
import { useWorkspaceStore } from '../../state/workspaceStore'
import { isEditCommand, type EditCommand } from './commandReceiver'
import { runEditCommand } from './editCommands'
import { findModelEntry, modelEntryFor, setTabSize } from './models'
import { modelKey } from './modelSync'
import { monaco } from './monacoSetup'
import { isEditorReadOnly } from './saveLogic'
import { defineEditorTheme, readToken, THEME_NAME } from './theme'
import { useEditorCommands } from './useEditorCommands'
import { isDialogOpen } from './useSaveShortcuts'
import { tr } from '../../i18n/tr'

/** Below this editor width the minimap would cost too much of the code column. */
const NARROW_WIDTH = 480

export interface MonacoEditorProps {
  /** Incremented to reveal and focus the damping widget. */
  readonly dampingRequest: number
  readonly onDampingAvailable: (available: boolean) => void
}

export default function MonacoEditor({ dampingRequest, onDampingAvailable }: MonacoEditorProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [editor, setEditor] = useState<monaco.editor.IStandaloneCodeEditor | null>(null)
  /** Registry key of the model on screen. */
  const shownRef = useRef<string | null>(null)

  const projectId = useWorkspaceStore((state) => state.project?.id ?? '')
  const activePath = useWorkspaceStore((state) => state.activeDocumentPath)
  const isReadOnly = useWorkspaceStore(isEditorReadOnly)
  const revealRequest = useWorkspaceStore((state) => state.revealRequest)
  const { fontSize, tabSize, wordWrap, minimap } = useSettingsStore(
    (state) => state.settings.editor,
  )
  const reducedMotion = useResolvedReducedMotion()
  const subscribeLayout = useCallback(
    (notify: () => void) => {
      const subscription = editor?.onDidLayoutChange(notify)
      return () => subscription?.dispose()
    },
    [editor],
  )
  const isNarrow = useSyncExternalStore(subscribeLayout, () => {
    const width = editor?.getLayoutInfo().width ?? 0
    return width > 0 && width < NARROW_WIDTH
  })
  const hasActive = useWorkspaceStore((state) =>
    state.openDocuments.some((document) => document.path === state.activeDocumentPath),
  )
  // The layout effect below swaps the model in before any passive effect reads this.
  const shownPath = editor && hasActive ? activePath : null

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    defineEditorTheme()
    const created = monaco.editor.create(container, {
      model: null,
      theme: THEME_NAME,
      automaticLayout: true,
      fontFamily: readToken('--family-code'),
      lineNumbers: 'on',
      renderLineHighlight: 'all',
      folding: true,
      detectIndentation: false,
      fixedOverflowWidgets: true,
      scrollBeyondLastLine: false,
      // Otherwise Monaco asks in its own dialog and may rewrite the file's content.
      unusualLineTerminators: 'off',
      padding: { top: 8, bottom: 8 },
    })
    const cursor = created.onDidChangeCursorPosition(({ position }) => {
      useWorkspaceStore.getState().setCursor({ line: position.lineNumber, column: position.column })
    })
    // Character widths measured before the web font arrived would misplace the cursor.
    void document.fonts.load(`14px ${readToken('--family-code')}`).then(() => {
      monaco.editor.remeasureFonts()
    })
    setEditor(created)

    return () => {
      const shown = shownRef.current
      const entry = shown === null ? undefined : findModelEntry(shown)
      if (entry && created.getModel() === entry.model) entry.viewState = created.saveViewState()
      shownRef.current = null
      cursor.dispose()
      created.dispose()
      setEditor(null)
    }
  }, [])

  // Swaps models, keeping the view state (cursor, scroll, folding) of each document.
  useLayoutEffect(() => {
    if (!editor) return
    const previous = shownRef.current
    const key = activePath === null ? null : modelKey(projectId, activePath)
    if (previous !== null && previous !== key) {
      // Absent when the model was disposed: closed, renamed or another project.
      const entry = findModelEntry(previous)
      if (entry && editor.getModel() === entry.model) entry.viewState = editor.saveViewState()
    }
    const state = useWorkspaceStore.getState()
    const active = state.openDocuments.find((document) => document.path === activePath)
    if (!active) {
      editor.setModel(null)
      shownRef.current = null
      state.setCursor(null)
      return
    }
    const { tabSize } = useSettingsStore.getState().settings.editor
    const entry = modelEntryFor(projectId, active, tabSize)
    if (editor.getModel() !== entry.model) {
      editor.setModel(entry.model)
      if (entry.viewState) editor.restoreViewState(entry.viewState)
    }
    shownRef.current = key
    const position = editor.getPosition()
    state.setCursor(position && { line: position.lineNumber, column: position.column })
  }, [editor, projectId, activePath])

  useEffect(() => {
    editor?.updateOptions({
      fontSize,
      lineHeight: Math.round((fontSize * 22) / 14),
      wordWrap: wordWrap ? 'on' : 'off',
      minimap: { enabled: minimap && !isNarrow, renderCharacters: false, maxColumn: 72 },
    })
    setTabSize(tabSize)
  }, [editor, fontSize, tabSize, wordWrap, minimap, isNarrow])

  useEffect(() => {
    editor?.updateOptions({
      cursorBlinking: reducedMotion ? 'solid' : 'blink',
      cursorSmoothCaretAnimation: reducedMotion ? 'off' : 'on',
      smoothScrolling: !reducedMotion,
    })
  }, [editor, reducedMotion])

  // A layout effect: no keystroke may get in between the store change and the lock.
  useLayoutEffect(() => {
    editor?.updateOptions({
      readOnly: isReadOnly,
      ariaLabel: tr(
        'Code editor, {0}. Press Ctrl+M to toggle whether Tab moves focus.',
        shownPath ?? 'no file',
      ),
    })
  }, [editor, isReadOnly, shownPath])

  useEffect(() => {
    if (!editor || !revealRequest || revealRequest.path !== shownPath) return
    const { start, end } = revealRequest.range
    const range = new monaco.Range(start.line, start.column, end.line, end.column)
    editor.setSelection(range)
    editor.revealRangeInCenterIfOutsideViewport(
      range,
      reducedMotion ? monaco.editor.ScrollType.Immediate : monaco.editor.ScrollType.Smooth,
    )
    editor.focus()
    useWorkspaceStore.getState().clearReveal(revealRequest.requestId)
  }, [editor, revealRequest, shownPath, reducedMotion])

  useEditorCommands(isEditCommand, (command: EditCommand) => {
    const focused = document.activeElement
    runEditCommand(command, {
      editor,
      focused: focused instanceof HTMLElement ? focused : null,
      isReadOnly: isEditorReadOnly(useWorkspaceStore.getState()),
      isCovered: useDiffStore.getState().diff !== null || isDialogOpen(),
      execInField: (name) => void document.execCommand(name),
    })
  })

  useEffect(() => onDampingAvailable(false), [onDampingAvailable])
  void dampingRequest

  return (
    <div
      className="h-full w-full"
      data-testid={shownPath === null ? undefined : 'editor-ready'}
      // Escape belongs to the editor here; the shell would otherwise restore a maximized panel.
      onKeyDown={(event) => {
        if (event.key === 'Escape') event.stopPropagation()
      }}
    >
      <div ref={containerRef} className="h-full w-full" />
    </div>
  )
}
