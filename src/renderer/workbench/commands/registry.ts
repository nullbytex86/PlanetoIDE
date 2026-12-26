/**
 * The single list of commands behind the menus, the palette and the shortcuts dialog. Stores are
 * read when a command is asked, never when the list is built.
 */
import type { ClipboardCommand, LayoutMode } from '@shared/types'
import { isSavedCustomLayout, layoutModeOf } from '../../layout/modes'
import { openPageExternally, previewPageFor } from '../../features/preview/pages'
import {
  MAXIMIZE_PANEL_SHORTCUT,
  PANEL_SHORTCUTS,
  TERMINAL_SHORTCUT,
  ZEN_SHORTCUT,
} from '../../layout/shortcuts'
import { shortcutLabel } from '../../platform'
import { isDesktop, planeto } from '../../services/planeto'
import { useEditorCommandStore, type EditorCommand } from '../../state/editorCommandStore'
import { useExplorerCommandStore } from '../../state/explorerCommandStore'
import { MOBILE_ACTIONS, useMobileStore, type MobileAction } from '../../state/mobileStore'
import { useMusicStore } from '../../state/musicStore'
import { isPanelOnScreen, useLayoutStore } from '../../state/layoutStore'
import { canGo, useNavigationStore } from '../../state/navigationStore'
import { useTerminalStore } from '../../state/terminalStore'
import { useWorkspaceStore } from '../../state/workspaceStore'
import { openActivity, revealEditor } from '../integration/navigation'
import { OPEN_FOLDER_SHORTCUT, openFolderFromShell } from '../openFolder'
import { reportFailure, useShellStore } from './shellStore'
import { tr } from '../../i18n/tr'

export type CommandCategory =
  'File' | 'Edit' | 'Selection' | 'View' | 'Go' | 'Run' | 'Terminal' | 'Tools' | 'Help'

export interface Command {
  readonly id: string
  readonly title: string
  readonly category: CommandCategory
  /** For display. Matching stays in the module that owns the shortcut. */
  readonly shortcut?: string
  /** `null`: available. Otherwise the reason shown to the user. */
  readonly unavailableReason: () => string | null
  readonly checked?: () => boolean
  readonly run: () => void | Promise<void>
}

const always = () => null
const desktop = () => (isDesktop ? null : tr('Only available in the desktop app'))
const isLive = () => useWorkspaceStore.getState().project?.source === 'live'
const openedFolder = () => (isLive() ? null : tr('Open a folder first'))
const writable = () => (isLive() ? null : tr('The demo project is not saved to disk'))
const activeDocument = () => {
  const { openDocuments, activeDocumentPath } = useWorkspaceStore.getState()
  return openDocuments.find((document) => document.path === activeDocumentPath)
}
const hasDocument = () => (activeDocument() ? null : tr('No file is open'))

type Extras = Partial<Pick<Command, 'shortcut' | 'unavailableReason' | 'checked'>>

function command(
  id: string,
  category: CommandCategory,
  rawTitle: string,
  run: Command['run'],
  extras: Extras = {},
): Command {
  return {
    id,
    category,
    get title() {
      return tr(rawTitle)
    },
    run,
    unavailableReason: always,
    ...extras,
    ...(extras.shortcut !== undefined && { shortcut: shortcutLabel(extras.shortcut) }),
  }
}

/** Editor commands act on a visible editor; undo and select all may also aim at a text field. */
function toEditor(request: EditorCommand): void {
  const fieldCommand = request === 'undo' || request === 'redo' || request === 'selectAll'
  const inField =
    typeof document !== 'undefined' && document.activeElement?.matches('input, textarea') === true
  if (!(fieldCommand && inField)) revealEditor()
  useEditorCommandStore.getState().dispatch(request)
}

function editorCommand(
  id: string,
  category: CommandCategory,
  title: string,
  request: EditorCommand,
  extras: Extras = {},
): Command {
  return command(id, category, title, () => toEditor(request), {
    unavailableReason: hasDocument,
    ...extras,
  })
}

/** Called directly, so that main still sees the click or key press that asked for it. */
const clipboard = (name: ClipboardCommand, title: string, shortcut: string): Command =>
  command(
    `edit.${name}`,
    'Edit',
    title,
    async () => void reportFailure(await planeto.window.runClipboardCommand(name)),
    { shortcut, unavailableReason: desktop },
  )

function newEntry(kind: 'file' | 'directory'): void {
  useExplorerCommandStore.getState().startCreate(kind)
  openActivity('explorer')
}

function mobileCommand(action: MobileAction): Command {
  const { title, platform } = MOBILE_ACTIONS[action]
  return command(
    `run.mobile.${action}`,
    'Run',
    title,
    () => useMobileStore.getState().run(action),
    {
      unavailableReason: () => {
        const { platforms } = useMobileStore.getState()
        const fits = platform === null ? platforms.length > 0 : platforms.includes(platform)
        return desktop() ?? (fits ? null : tr('Open a mobile app project first'))
      },
    },
  )
}

async function openFile(): Promise<void> {
  revealEditor()
  reportFailure(await useWorkspaceStore.getState().openFile())
}

export async function openRecentFolder(recentId: string): Promise<void> {
  reportFailure(await useWorkspaceStore.getState().openRecent(recentId))
}

const layout = () => useLayoutStore.getState().layout

function layoutMode(mode: Exclude<LayoutMode, 'zen' | 'custom'>, title: string): Command {
  return command(
    `view.layout.${mode}`,
    'View',
    title,
    () => useLayoutStore.getState().setMode(mode),
    { checked: () => layoutModeOf(layout()) === mode },
  )
}

function panel(
  id: string,
  title: string,
  name: 'primarySidebar' | 'rightSidebar' | 'bottomPanel' | 'preview',
): Command {
  return command(id, 'View', title, () => useLayoutStore.getState().togglePanel(name), {
    shortcut: PANEL_SHORTCUTS[name],
    checked: () => isPanelOnScreen(useLayoutStore.getState(), name),
  })
}

function history(id: string, title: string, direction: -1 | 1, shortcut: string): Command {
  return command(id, 'Go', title, () => useNavigationStore.getState().go(direction), {
    shortcut,
    unavailableReason: () =>
      canGo(useNavigationStore.getState(), direction)
        ? null
        : tr('No {0} location', direction === -1 ? tr('earlier') : tr('later')),
  })
}

const terminalReason = () =>
  desktop() ?? (isLive() ? null : tr('Terminals run in an opened folder'))

async function newTerminal(): Promise<void> {
  // Profiles first: the panel would otherwise start listing them while the shell is requested.
  await useTerminalStore.getState().start()
  useLayoutStore.getState().showBottomTab('terminal')
  await useTerminalStore.getState().createSession()
}

export const COMMANDS: readonly Command[] = [
  command('file.newFile', 'File', 'New File', () => newEntry('file'), {
    shortcut: 'Ctrl+N',
    unavailableReason: openedFolder,
  }),
  command('file.newFolder', 'File', 'New Folder', () => newEntry('directory'), {
    unavailableReason: openedFolder,
  }),
  command(
    'file.newProject',
    'File',
    'New Project...',
    () => useShellStore.getState().openDialog('newProject'),
    { unavailableReason: desktop },
  ),
  command('file.openFile', 'File', 'Open File...', openFile, { unavailableReason: openedFolder }),
  command('file.openFolder', 'File', 'Open Folder...', openFolderFromShell, {
    shortcut: OPEN_FOLDER_SHORTCUT,
    unavailableReason: desktop,
  }),
  editorCommand('file.save', 'File', 'Save', 'save', {
    shortcut: 'Ctrl+S',
    unavailableReason: () => hasDocument() ?? writable(),
  }),
  editorCommand('file.saveAs', 'File', 'Save As...', 'saveAs', {
    unavailableReason: () => hasDocument() ?? writable(),
  }),
  editorCommand('file.saveAll', 'File', 'Save All', 'saveAll', {
    shortcut: 'Ctrl+Shift+S',
    unavailableReason: writable,
  }),
  editorCommand('file.closeEditor', 'File', 'Close Editor', 'closeActive', { shortcut: 'Ctrl+W' }),
  command(
    'file.closeProject',
    'File',
    'Close Project',
    async () => void reportFailure(await useWorkspaceStore.getState().closeFolder()),
    { unavailableReason: openedFolder },
  ),
  command(
    'file.preferences',
    'File',
    'Preferences...',
    () => useShellStore.getState().openSettings(),
    { shortcut: 'Ctrl+,' },
  ),
  command(
    'file.exit',
    'File',
    'Exit',
    async () => void reportFailure(await planeto.window.close()),
    { unavailableReason: desktop },
  ),

  editorCommand('edit.undo', 'Edit', 'Undo', 'undo', {
    shortcut: 'Ctrl+Z',
    unavailableReason: always,
  }),
  editorCommand('edit.redo', 'Edit', 'Redo', 'redo', {
    shortcut: 'Ctrl+Y',
    unavailableReason: always,
  }),
  clipboard('cut', 'Cut', 'Ctrl+X'),
  clipboard('copy', 'Copy', 'Ctrl+C'),
  clipboard('paste', 'Paste', 'Ctrl+V'),
  editorCommand('edit.find', 'Edit', 'Find', 'find', { shortcut: 'Ctrl+F' }),
  editorCommand('edit.replace', 'Edit', 'Replace', 'replace', {
    shortcut: 'Ctrl+H',
    unavailableReason: () =>
      hasDocument() ?? (activeDocument()?.isReadOnly ? tr('The file is read-only') : null),
  }),
  command('edit.findInFiles', 'Edit', 'Find in Files', () => openActivity('search'), {
    shortcut: 'Ctrl+Shift+F',
  }),

  editorCommand('selection.selectAll', 'Selection', 'Select All', 'selectAll', {
    shortcut: 'Ctrl+A',
  }),
  editorCommand('selection.expand', 'Selection', 'Expand Selection', 'expandSelection', {
    shortcut: 'Shift+Alt+Right',
  }),
  editorCommand('selection.shrink', 'Selection', 'Shrink Selection', 'shrinkSelection', {
    shortcut: 'Shift+Alt+Left',
  }),
  editorCommand('selection.cursorAbove', 'Selection', 'Add Cursor Above', 'addCursorAbove', {
    shortcut: 'Ctrl+Alt+Up',
  }),
  editorCommand('selection.cursorBelow', 'Selection', 'Add Cursor Below', 'addCursorBelow', {
    shortcut: 'Ctrl+Alt+Down',
  }),
  editorCommand(
    'selection.nextOccurrence',
    'Selection',
    'Add Next Occurrence',
    'addNextOccurrence',
    { shortcut: 'Ctrl+D' },
  ),

  command(
    'view.commandPalette',
    'View',
    'Command Palette...',
    () => useShellStore.getState().openPalette('commands'),
    { shortcut: 'Ctrl+Shift+P' },
  ),
  command('view.explorer', 'View', 'Explorer', () => openActivity('explorer'), {
    shortcut: 'Ctrl+Shift+E',
  }),
  command('view.search', 'View', 'Search', () => openActivity('search')),
  command('view.sourceControl', 'View', 'Source Control', () => openActivity('source-control'), {
    shortcut: 'Ctrl+Shift+G',
  }),
  panel('view.aiAssistant', 'AI Assistant', 'rightSidebar'),
  panel('view.preview', 'Live Preview', 'preview'),
  command('view.miniPlayer', 'View', 'Mini Player', () => useMusicStore.getState().toggleOpen(), {
    checked: () => useMusicStore.getState().open,
  }),
  command(
    'view.terminal',
    'View',
    'Terminal',
    () => useLayoutStore.getState().showBottomTab('terminal'),
    { shortcut: TERMINAL_SHORTCUT },
  ),
  panel('view.primarySidebar', 'Primary Sidebar', 'primarySidebar'),
  panel('view.bottomPanel', 'Bottom Panel', 'bottomPanel'),
  layoutMode('split', 'Split View'),
  layoutMode('code', 'Code Only'),
  layoutMode('ai', 'AI Focus'),
  command(
    'view.layout.custom',
    'View',
    'Custom Layout',
    () => useLayoutStore.getState().setMode('custom'),
    {
      checked: () => layoutModeOf(layout()) === 'custom' && isSavedCustomLayout(layout()),
      unavailableReason: () => (layout().customLayout ? null : tr('Save a layout first')),
    },
  ),
  command('view.saveLayout', 'View', 'Save Current Layout', () =>
    useLayoutStore.getState().saveCustomLayout(),
  ),
  command('view.resetLayout', 'View', 'Reset Layout', () =>
    useLayoutStore.getState().resetLayout(),
  ),
  command('view.zen', 'View', 'Zen Mode', () => useLayoutStore.getState().toggleZen(), {
    shortcut: ZEN_SHORTCUT,
    checked: () => layout().zen,
  }),
  command(
    'view.zoomIn',
    'View',
    'Zoom In',
    async () => void reportFailure(await planeto.window.zoom('in')),
    { shortcut: 'Ctrl+=', unavailableReason: desktop },
  ),
  command(
    'view.zoomOut',
    'View',
    'Zoom Out',
    async () => void reportFailure(await planeto.window.zoom('out')),
    { shortcut: 'Ctrl+-', unavailableReason: desktop },
  ),
  command(
    'view.zoomReset',
    'View',
    'Reset Zoom',
    async () => void reportFailure(await planeto.window.zoom('reset')),
    { shortcut: 'Ctrl+0', unavailableReason: desktop },
  ),

  history('go.back', 'Back', -1, 'Alt+Left'),
  history('go.forward', 'Forward', 1, 'Alt+Right'),
  command('go.file', 'Go', 'Go to File...', () => useShellStore.getState().openPalette('files'), {
    shortcut: 'Ctrl+P',
  }),
  editorCommand('go.line', 'Go', 'Go to Line...', 'gotoLine', { shortcut: 'Ctrl+G' }),
  editorCommand('go.definition', 'Go', 'Go to Definition', 'gotoDefinition', { shortcut: 'F12' }),
  editorCommand('go.nextProblem', 'Go', 'Next Problem', 'nextProblem', { shortcut: 'F8' }),
  editorCommand('go.previousProblem', 'Go', 'Previous Problem', 'previousProblem', {
    shortcut: 'Shift+F8',
  }),

  command(
    'run.openPage',
    'Run',
    'Open Page in Browser',
    async () => {
      const { project, activeDocumentPath } = useWorkspaceStore.getState()
      const id = project?.source === 'live' ? project.id : null
      reportFailure(await openPageExternally(id, previewPageFor(activeDocumentPath)))
    },
    { unavailableReason: desktop },
  ),

  mobileCommand('phone'),
  mobileCommand('android'),
  mobileCommand('buildApk'),
  mobileCommand('buildIos'),

  command('terminal.new', 'Terminal', 'New Terminal', newTerminal, {
    unavailableReason: terminalReason,
  }),
  command(
    'terminal.close',
    'Terminal',
    'Close Terminal',
    () => {
      const { activeId, closeSession } = useTerminalStore.getState()
      if (activeId !== null) closeSession(activeId)
    },
    {
      unavailableReason: () =>
        terminalReason() ??
        (useTerminalStore.getState().activeId === null ? tr('No terminal is open') : null),
    },
  ),
  command(
    'terminal.maximize',
    'Terminal',
    'Maximize Panel',
    () => useLayoutStore.getState().toggleMaximized('bottomPanel'),
    { shortcut: MAXIMIZE_PANEL_SHORTCUT, checked: () => layout().maximized === 'bottomPanel' },
  ),

  command(
    'tools.devTools',
    'Tools',
    'Developer Tools',
    async () => void reportFailure(await planeto.window.toggleDevTools()),
    { shortcut: 'Ctrl+Shift+I' },
  ),

  command('help.shortcuts', 'Help', 'Keyboard Shortcuts', () =>
    useShellStore.getState().openDialog('shortcuts'),
  ),
  command('help.about', 'Help', 'About PlanetoIDE', () =>
    useShellStore.getState().openDialog('about'),
  ),
]

const BY_ID = new Map(COMMANDS.map((entry) => [entry.id, entry]))

export const findCommand = (id: string): Command | undefined => BY_ID.get(id)

/** Hidden commands are absent from the menus and the palette, not disabled. */
export function isHidden(id: string): boolean {
  // The developer tools exist in development builds only.
  return id === 'tools.devTools' && useShellStore.getState().appInfo?.isPackaged !== false
}
