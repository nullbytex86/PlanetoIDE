/** The menus: which commands, in which order. Labels and behavior come from the registry. */
import { useWorkspaceStore } from '../../state/workspaceStore'
import { findCommand, isHidden, openRecentFolder } from './registry'
import { tr } from '../../i18n/tr'

export const SEPARATOR = '-'

export type MenuEntry =
  /** A command id, or `SEPARATOR`. */
  | string
  | { readonly command: string; readonly label: string }
  | { readonly label: string; readonly entries: readonly MenuEntry[] }
  /** The submenu of recently opened folders, built from the workspace. */
  | { readonly recent: string }

export interface Menu {
  readonly label: string
  readonly entries: readonly MenuEntry[]
}

export const LAYOUT_ENTRIES: readonly MenuEntry[] = [
  'view.layout.split',
  'view.layout.code',
  'view.layout.ai',
  'view.layout.custom',
  SEPARATOR,
  'view.saveLayout',
  'view.resetLayout',
]

export const MENUS: readonly Menu[] = [
  {
    label: 'File',
    entries: [
      'file.newFile',
      'file.newFolder',
      'file.newProject',
      SEPARATOR,
      'file.openFile',
      'file.openFolder',
      { recent: 'Open Recent' },
      SEPARATOR,
      'file.save',
      'file.saveAs',
      'file.saveAll',
      SEPARATOR,
      'file.closeEditor',
      'file.closeProject',
      SEPARATOR,
      'file.preferences',
      'file.exit',
    ],
  },
  {
    label: 'Edit',
    entries: [
      'edit.undo',
      'edit.redo',
      SEPARATOR,
      'edit.cut',
      'edit.copy',
      'edit.paste',
      SEPARATOR,
      'edit.find',
      'edit.replace',
      'edit.findInFiles',
    ],
  },
  {
    label: 'Selection',
    entries: [
      'selection.selectAll',
      'selection.expand',
      'selection.shrink',
      SEPARATOR,
      'selection.cursorAbove',
      'selection.cursorBelow',
      'selection.nextOccurrence',
    ],
  },
  {
    label: 'View',
    entries: [
      'view.commandPalette',
      SEPARATOR,
      'view.explorer',
      'view.search',
      'view.sourceControl',
      'view.aiAssistant',
      'view.terminal',
      'view.preview',
      'view.miniPlayer',
      SEPARATOR,
      { label: 'Layout', entries: LAYOUT_ENTRIES },
      'view.zen',
      SEPARATOR,
      'view.zoomIn',
      'view.zoomOut',
      'view.zoomReset',
    ],
  },
  {
    label: 'Go',
    entries: [
      'go.back',
      'go.forward',
      SEPARATOR,
      'go.file',
      'go.line',
      'go.definition',
      SEPARATOR,
      'go.nextProblem',
      'go.previousProblem',
    ],
  },
  {
    label: 'Run',
    entries: [
      'view.preview',
      'run.openPage',
      SEPARATOR,
      'run.mobile.phone',
      'run.mobile.android',
      'run.mobile.buildApk',
      'run.mobile.buildIos',
    ],
  },
  {
    label: 'Terminal',
    entries: [
      'terminal.new',
      'terminal.close',
      SEPARATOR,
      { command: 'view.terminal', label: 'Show Terminal' },
      'terminal.maximize',
    ],
  },
  {
    label: 'Tools',
    entries: ['tools.devTools', 'view.commandPalette', SEPARATOR, 'file.preferences'],
  },
  { label: 'Help', entries: ['help.shortcuts', 'help.about'] },
]

export interface MenuItem {
  readonly key: string
  readonly label: string
  readonly detail?: string
  readonly role: 'menuitem' | 'menuitemcheckbox' | 'menuitemradio'
  readonly checked?: boolean
  /** Why the item cannot be used; `null` when it can. */
  readonly reason: string | null
  /** A line is drawn above the item. */
  readonly separated: boolean
  readonly children?: readonly MenuItem[]
  readonly run?: () => void | Promise<void>
}

function recentItems(label: string): Omit<MenuItem, 'separated'> {
  const folders = useWorkspaceStore.getState().recentFolders
  return {
    key: label,
    label,
    role: 'menuitem',
    reason: folders.length === 0 ? tr('No recent folders') : null,
    children: folders.map((folder) => ({
      key: folder.id,
      label: folder.name,
      detail: folder.parentName,
      role: 'menuitem',
      reason: null,
      separated: false,
      run: () => openRecentFolder(folder.id),
    })),
  }
}

function resolve(entry: MenuEntry): Omit<MenuItem, 'separated'> | undefined {
  if (typeof entry !== 'string') {
    if ('recent' in entry) return recentItems(tr(entry.recent))
    if ('entries' in entry) {
      const label = tr(entry.label)
      return {
        key: entry.label,
        label,
        role: 'menuitem',
        reason: null,
        children: resolveMenu(entry.entries),
      }
    }
  }
  const id = typeof entry === 'string' ? entry : entry.command
  const command = findCommand(id)
  if (!command || isHidden(id)) return undefined
  const radio = id.startsWith('view.layout.')
  return {
    key: id,
    label: typeof entry === 'string' ? command.title : tr(entry.label),
    detail: command.shortcut,
    role: radio ? 'menuitemradio' : command.checked ? 'menuitemcheckbox' : 'menuitem',
    checked: command.checked?.(),
    reason: command.unavailableReason(),
    run: command.run,
  }
}

/** A snapshot of the items as they are now; hidden commands are left out. */
export function resolveMenu(entries: readonly MenuEntry[]): MenuItem[] {
  const items: MenuItem[] = []
  let separated = false
  for (const entry of entries) {
    if (entry === SEPARATOR) {
      separated = items.length > 0
      continue
    }
    const item = resolve(entry)
    if (!item) continue
    items.push({ ...item, separated })
    separated = false
  }
  return items
}
