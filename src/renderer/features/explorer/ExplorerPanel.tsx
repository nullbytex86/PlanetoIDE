import type { FileTreeNode, GitFileChange, OperationResult, WorkspacePath } from '@shared/types'
import { WORKSPACE_LIMITS } from '@shared/workspace-protocol'
import {
  ChevronRight,
  ChevronsDownUp,
  Columns2,
  FilePlus,
  FolderOpen,
  FolderPlus,
  GitBranch,
  MoreVertical,
  Search,
  SearchX,
  X,
} from 'lucide-react'
import {
  Fragment,
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
} from 'react'
import { cx } from '../../components/ui/cx'
import { EmptyState } from '../../components/ui/EmptyState'
import { IconButton } from '../../components/ui/IconButton'
import { tr } from '../../i18n/tr'
import { shortcutLabel } from '../../platform'
import { gitService as demoGitService } from '../../mocks/git'
import { findNode, parentOf } from '../../services/workspaceTree'
import { useExplorerCommandStore } from '../../state/explorerCommandStore'
import { useGitStore } from '../../state/gitStore'
import { useWorkspaceStore } from '../../state/workspaceStore'
import { useShellStore } from '../../workbench/commands/shellStore'
import { takeCreateRequest } from './commandRequest'
import { ContextMenu, type ContextMenuItem } from './ContextMenu'
import { FileTypeIcon } from './FileTypeIcon'
import { NameInput } from './NameInput'
import { OutlineCard } from './OutlineCard'
import { filterTree, visibleRows, type TreeRow } from './tree'

const READ_ONLY_REASON = tr('File operations are not available in the demo project.')

interface MenuState {
  readonly path: WorkspacePath | null
  readonly x: number
  readonly y: number
}

type Editing =
  | { readonly type: 'rename'; readonly path: WorkspacePath }
  | { readonly type: 'create'; readonly parent: WorkspacePath; readonly kind: 'file' | 'directory' }

type FilterChipId = 'tsx' | 'src' | 'git'

const indent = (level: number) => ({
  paddingLeft: `calc(6px + ${level - 1} * 14px)`,
})

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const kb = bytes / 1024
  return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`
}

/** A line about a folder that is not an entry of it. */
function TreeNote({ level, text }: { readonly level: number; readonly text: string }) {
  return (
    <li role="none" style={indent(level)} className="text-label text-fg-secondary py-1 pr-2">
      <span className="pl-5">{text}</span>
    </li>
  )
}

const TRUNCATED = tr('Only the first {0} entries are shown.', WORKSPACE_LIMITS.directoryEntries)

export interface ExplorerPanelProps {
  /** Called after a file was opened from the tree, e.g. to bring the editor into view. */
  readonly onFileOpened?: (path: WorkspacePath) => void
  /** Switches to the Git tab inside Explorer. */
  readonly onOpenGitView?: () => void
}

export function ExplorerPanel({ onFileOpened, onOpenGitView }: ExplorerPanelProps) {
  const project = useWorkspaceStore((state) => state.project)
  const tree = useWorkspaceStore((state) => state.tree)
  const openDocuments = useWorkspaceStore((state) => state.openDocuments)
  const activeDocumentPath = useWorkspaceStore((state) => state.activeDocumentPath)
  const status = useWorkspaceStore((state) => state.status)
  const errorMessage = useWorkspaceStore((state) => state.errorMessage)
  const storeNotice = useWorkspaceStore((state) => state.notice)
  const isRootTruncated = useWorkspaceStore((state) => state.isRootTruncated)
  const expandedPaths = useWorkspaceStore((state) => state.expandedPaths)
  const selectedPath = useWorkspaceStore((state) => state.selectedPath)
  const load = useWorkspaceStore((state) => state.load)
  const toggleExpanded = useWorkspaceStore((state) => state.toggleExpanded)
  const select = useWorkspaceStore((state) => state.select)
  const openDocument = useWorkspaceStore((state) => state.openDocument)
  const createRequest = useExplorerCommandStore((state) => state.request)
  const gitRepo = useGitStore((state) => state.repository)

  const [query, setQuery] = useState('')
  const [activeChips, setActiveChips] = useState<readonly FilterChipId[]>([])
  const [demoChanges, setDemoChanges] = useState<readonly GitFileChange[]>([])
  const [showOutline, setShowOutline] = useState(true)
  const [focusedPath, setFocusedPath] = useState<WorkspacePath | null>(null)
  const [menu, setMenu] = useState<MenuState | null>(null)
  const [editing, setEditing] = useState<Editing | null>(null)
  const [notice, setNotice] = useState('')
  const treeRef = useRef<HTMLUListElement>(null)
  const pendingFocus = useRef<WorkspacePath | null>(null)

  const live = project?.source === 'live'

  // Load demo git status badges when in starter workspace; live workspace uses real gitStore
  useEffect(() => {
    if (live) return
    let active = true
    void demoGitService.getStatus().then((res) => {
      if (active && res.ok) setDemoChanges(res.value.changes)
    })
    return () => {
      active = false
    }
  }, [live])

  const gitChangeMap = useMemo(() => {
    const changes = live ? (gitRepo?.state === 'ready' ? gitRepo.status.changes : []) : demoChanges
    const map = new Map<string, GitFileChange>()
    for (const c of changes) map.set(c.path, c)
    return map
  }, [live, gitRepo, demoChanges])

  const sizeByPath = useMemo(() => {
    const map = new Map<string, number>()
    for (const doc of openDocuments) {
      map.set(doc.path, new TextEncoder().encode(doc.content).length)
    }
    return map
  }, [openDocuments])

  const toggleChip = (chip: FilterChipId) => {
    setActiveChips((prev) =>
      prev.includes(chip) ? prev.filter((c) => c !== chip) : [...prev, chip],
    )
  }

  const filtering = query.trim() !== '' || activeChips.length > 0

  const rows = useMemo(() => {
    const baseTree = query.trim() ? filterTree(tree, query) : tree
    const all = visibleRows(baseTree, (node) =>
      filtering ? node.loadState !== 'unloaded' : expandedPaths.includes(node.path),
    )
    if (activeChips.length === 0) return all

    const matchesChips = (path: string) => {
      if (activeChips.includes('tsx') && !/\.(tsx|ts)$/i.test(path)) return false
      if (activeChips.includes('src') && !path.startsWith('src/')) return false
      if (activeChips.includes('git') && !gitChangeMap.has(path)) return false
      return true
    }

    const keepDirs = new Set<string>()
    const matchingFiles = new Set<string>()
    for (const r of all) {
      if (r.node.kind === 'file' && matchesChips(r.node.path)) {
        matchingFiles.add(r.node.path)
        let p = parentOf(r.node.path)
        while (p) {
          keepDirs.add(p)
          p = parentOf(p)
        }
      }
    }
    return all.filter(
      (r) =>
        (r.node.kind === 'file' && matchingFiles.has(r.node.path)) ||
        (r.node.kind === 'directory' && keepDirs.has(r.node.path)),
    )
  }, [tree, query, filtering, expandedPaths, activeChips, gitChangeMap])

  const tabStop =
    [focusedPath, selectedPath, activeDocumentPath].find((path) =>
      rows.some((row) => row.node.path === path),
    ) ??
    rows[0]?.node.path ??
    null

  const rowElement = useCallback(
    (path: WorkspacePath) =>
      [...(treeRef.current?.querySelectorAll<HTMLElement>('[role="treeitem"]') ?? [])].find(
        (element) => element.dataset.path === path,
      ),
    [],
  )

  useEffect(() => {
    if (pendingFocus.current === null || editing) return
    const element = rowElement(pendingFocus.current)
    if (!element) return
    pendingFocus.current = null
    element.focus()
  }, [rows, editing, rowElement])

  const focusRow = (row: TreeRow | undefined) => {
    if (!row) return
    setFocusedPath(row.node.path)
    rowElement(row.node.path)?.focus()
  }

  const report = (result: OperationResult<unknown>) => {
    if (result.ok) return
    const { code, message } = result.error
    if (code !== 'CANCELLED' && code !== 'STALE_WORKSPACE') setNotice(message)
  }

  const activate = async (node: FileTreeNode) => {
    select(node.path)
    setNotice('')
    if (node.kind === 'directory') {
      if (!filtering) toggleExpanded(node.path)
      return
    }
    const result = await openDocument(node.path)
    if (result.ok) onFileOpened?.(node.path)
    else report(result)
  }

  const folderFor = (node: FileTreeNode | undefined): WorkspacePath => {
    if (!node) return ''
    return node.kind === 'directory' ? node.path : parentOf(node.path)
  }

  const startCreate = (kind: 'file' | 'directory', parent: WorkspacePath) => {
    if (!live) return setNotice(READ_ONLY_REASON)
    setNotice('')
    setQuery('')
    setActiveChips([])
    const parts = parent === '' ? [] : parent.split('/')
    for (let depth = 1; depth <= parts.length; depth += 1) {
      const folder = parts.slice(0, depth).join('/')
      if (!useWorkspaceStore.getState().expandedPaths.includes(folder)) toggleExpanded(folder)
    }
    setEditing({ type: 'create', parent, kind })
  }

  const createInSelection = (kind: 'file' | 'directory') => {
    const selected = selectedPath === null ? null : findNode(tree, selectedPath)
    startCreate(kind, folderFor(selected ?? undefined))
  }

  const collapseAll = () => {
    const expanded = [...useWorkspaceStore.getState().expandedPaths]
    for (const p of expanded) toggleExpanded(p)
  }

  const handleRequest = useEffectEvent(() => {
    const kind = takeCreateRequest(createRequest)
    if (kind !== null) createInSelection(kind)
  })
  useEffect(() => {
    if (status !== 'ready') return
    const timer = window.setTimeout(() => handleRequest())
    return () => window.clearTimeout(timer)
  }, [createRequest, status])

  const startRename = (path: WorkspacePath) => {
    if (!live) return setNotice(READ_ONLY_REASON)
    setNotice('')
    setEditing({ type: 'rename', path })
  }

  const trash = async (row: TreeRow) => {
    if (!live) return setNotice(READ_ONLY_REASON)
    setNotice('')
    const index = rows.indexOf(row)
    const after = rows.slice(index + 1).find((other) => other.level <= row.level)
    const neighbour = (after ?? rows[index - 1])?.node.path ?? null
    const result = await useWorkspaceStore.getState().trashEntry(row.node.path)
    if (result.ok && neighbour !== null) {
      setFocusedPath(neighbour)
      rowElement(neighbour)?.focus()
    } else {
      rowElement(row.node.path)?.focus()
      report(result)
    }
  }

  const submitName = async (current: Editing, name: string) => {
    const store = useWorkspaceStore.getState()
    const result =
      current.type === 'rename'
        ? await store.renameEntry(current.path, name)
        : current.kind === 'file'
          ? await store.createFile(current.parent, name)
          : await store.createDirectory(current.parent, name)
    if (result.ok) pendingFocus.current = result.value
    return result
  }

  const closeEditing = (current: Editing, restoreFocus: boolean) => {
    if (restoreFocus && pendingFocus.current === null) {
      pendingFocus.current = current.type === 'rename' ? current.path : tabStop
    }
    setEditing(null)
  }

  const openMenu = (path: WorkspacePath | null, x: number, y: number) => {
    if (path !== null) {
      setFocusedPath(path)
      select(path)
    }
    setMenu({ path, x, y })
  }

  const openMenuAtRow = (path: WorkspacePath, element: HTMLElement) => {
    const rect = element.getBoundingClientRect()
    openMenu(path, rect.left + rect.width / 3, rect.bottom)
  }

  const menuPath = menu?.path ?? null
  const closeMenu = useCallback(
    (restoreFocus: boolean) => {
      setMenu(null)
      if (restoreFocus && menuPath !== null) rowElement(menuPath)?.focus()
    },
    [menuPath, rowElement],
  )

  const handleKeyDown = (event: KeyboardEvent<HTMLUListElement>) => {
    const index = rows.findIndex((row) => row.node.path === tabStop)
    const row = rows[index]
    if (!row || event.ctrlKey || event.altKey || event.metaKey) return
    const { node } = row
    const actions: Record<string, () => void> = {
      ArrowDown: () => focusRow(rows[index + 1]),
      ArrowUp: () => focusRow(rows[index - 1]),
      Home: () => focusRow(rows[0]),
      End: () => focusRow(rows[rows.length - 1]),
      ArrowRight: () => {
        if (node.kind !== 'directory') return
        if (!row.expanded) toggleExpanded(node.path)
        else if (rows[index + 1]?.parentPath === node.path) focusRow(rows[index + 1])
      },
      ArrowLeft: () => {
        if (node.kind === 'directory' && row.expanded && !filtering) toggleExpanded(node.path)
        else focusRow(rows.find((other) => other.node.path === row.parentPath))
      },
      Enter: () => void activate(node),
      ' ': () => void activate(node),
      F2: () => startRename(node.path),
      Delete: () => void trash(row),
      ContextMenu: () => openMenuAtRow(node.path, event.target as HTMLElement),
    }
    const action = event.shiftKey && event.key === 'F10' ? actions.ContextMenu : actions[event.key]
    if (action) {
      event.preventDefault()
      action()
      return
    }
    if (event.key.length !== 1) return
    const initial = event.key.toLowerCase()
    const ordered = [...rows.slice(index + 1), ...rows.slice(0, index + 1)]
    focusRow(ordered.find((other) => other.node.name.toLowerCase().startsWith(initial)))
  }

  const handleContextMenu = (event: MouseEvent, path: WorkspacePath | null) => {
    event.preventDefault()
    event.stopPropagation()
    openMenu(path, event.clientX, event.clientY)
  }

  const menuRow = rows.find((row) => row.node.path === menu?.path)

  const menuItems = (row: TreeRow | undefined): ContextMenuItem[] => {
    const parent = folderFor(row?.node)
    const creation: ContextMenuItem[] = [
      {
        label: tr('New File'),
        onSelect: live ? () => startCreate('file', parent) : undefined,
      },
      {
        label: tr('New Folder'),
        onSelect: live ? () => startCreate('directory', parent) : undefined,
      },
    ]
    if (!row) return creation
    const { node } = row
    const primary: ContextMenuItem =
      node.kind === 'file'
        ? node.languageId === null
          ? { label: tr('Open') }
          : { label: tr('Open'), onSelect: () => void activate(node) }
        : {
            label: row.expanded ? tr('Collapse') : tr('Expand'),
            onSelect: filtering ? undefined : () => void activate(node),
          }
    return [
      primary,
      ...creation,
      { label: tr('Rename'), onSelect: live ? () => startRename(node.path) : undefined },
      { label: tr('Delete'), onSelect: live ? () => void trash(row) : undefined },
    ]
  }

  const menuReason = () => {
    const binary = menuRow?.node.kind === 'file' && menuRow.node.languageId === null
    const cannotOpen = binary ? tr('This file cannot be opened as text.') : ''
    return [cannotOpen, live ? '' : READ_ONLY_REASON].filter(Boolean).join(' ')
  }

  const createRow = (current: Editing & { type: 'create' }, level: number) => (
    <li role="none" style={indent(level)} className="flex min-h-[32px] items-center gap-1.5 pr-2">
      <span aria-hidden="true" className="size-3.5 shrink-0" />
      <FileTypeIcon name="" folder={current.kind === 'directory' ? 'closed' : undefined} />
      <NameInput
        label={current.kind === 'file' ? tr('New file name') : tr('New folder name')}
        initialName=""
        onSubmit={(name) => submitName(current, name)}
        onClose={(restoreFocus) => closeEditing(current, restoreFocus)}
      />
    </li>
  )

  const renderGitBadge = (change: GitFileChange | undefined) => {
    if (!change) return null
    if (change.kind === 'added' || change.kind === 'untracked') {
      return (
        <span className="rounded-[5px] border border-[#22C55E]/30 bg-[#22C55E]/15 px-1.5 py-[1px] text-[10px] font-medium text-[#4ADE80]">
          {tr('Added')}
        </span>
      )
    }
    if (change.kind === 'modified') {
      return (
        <span className="rounded-[5px] border border-[#F59E0B]/30 bg-[#F59E0B]/15 px-1.5 py-[1px] text-[10px] font-semibold text-[#FBBF24]">
          M
        </span>
      )
    }
    return (
      <span className="rounded-[5px] border border-[#EF4444]/30 bg-[#EF4444]/15 px-1.5 py-[1px] text-[10px] font-semibold text-[#F87171]">
        D
      </span>
    )
  }

  const renderRow = (row: TreeRow) => {
    const { node, level, expanded } = row
    const isActiveDoc =
      !node.kind || node.kind === 'file' ? node.path === activeDocumentPath : false
    const selected = node.path === selectedPath || isActiveDoc
    const directory = node.kind === 'directory'
    const loadState = node.kind === 'directory' ? node.loadState : undefined
    const renaming = editing?.type === 'rename' && editing.path === node.path ? editing : null
    const gitChange = gitChangeMap.get(node.path)
    const fileSize = !directory ? sizeByPath.get(node.path) : undefined

    return (
      <Fragment key={node.path}>
        <li
          role="treeitem"
          data-path={node.path}
          aria-label={renaming ? node.name : undefined}
          aria-level={level}
          aria-posinset={row.position}
          aria-setsize={row.setSize}
          aria-selected={selected}
          aria-expanded={directory ? expanded : undefined}
          aria-busy={loadState === 'loading' || undefined}
          tabIndex={node.path === tabStop ? 0 : -1}
          onFocus={() => setFocusedPath(node.path)}
          onClick={(event) => {
            event.stopPropagation()
            if (!renaming) void activate(node)
          }}
          onContextMenu={(event) => handleContextMenu(event, node.path)}
          style={indent(level)}
          className={cx(
            'group relative my-[2px] flex min-h-[32px] cursor-pointer items-center gap-1.5 rounded-[8px] border pr-2 text-[13px] transition-all duration-150 outline-none focus-visible:border-[#BC93FF]/60',
            selected && !directory
              ? 'border-[#BC93FF]/45 bg-[#BC93FF]/[0.11] text-[#F4F4F6] shadow-[0_0_14px_rgba(188,147,255,0.14)]'
              : directory && expanded
                ? 'border-[rgba(255,255,255,0.06)] bg-[#16171E]/80 text-[#E4E6EB] hover:bg-[#1B1C25]'
                : 'border-transparent text-[#C8CCD8] hover:border-[rgba(255,255,255,0.06)] hover:bg-[#1A1B21]/80 hover:text-[#F4F4F6]',
          )}
        >
          {directory ? (
            <ChevronRight
              aria-hidden="true"
              className={cx(
                'size-3.5 shrink-0 text-[#727885] transition-transform duration-150 motion-reduce:transition-none',
                expanded && 'rotate-90 text-[#999BA8]',
              )}
            />
          ) : (
            <span aria-hidden="true" className="size-3.5 shrink-0" />
          )}
          <FileTypeIcon
            name={node.name}
            folder={directory ? (expanded ? 'open' : 'closed') : undefined}
          />
          {renaming ? (
            <NameInput
              label={tr('New name for {0}', node.name)}
              initialName={node.name}
              onSubmit={(name) => submitName(renaming, name)}
              onClose={(restoreFocus) => closeEditing(renaming, restoreFocus)}
            />
          ) : (
            <span
              className={cx('min-w-0 flex-1 truncate', selected && !directory && 'font-medium')}
            >
              {node.name}
            </span>
          )}

          {/* Right-aligned hover actions (on active/hovered file) OR metadata pills */}
          {!renaming && !directory && (
            <div className="flex shrink-0 items-center gap-1">
              {selected ? (
                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    aria-label={tr('Open')}
                    onClick={(event) => {
                      event.stopPropagation()
                      void activate(node)
                    }}
                    className="flex size-5 items-center justify-center rounded-[5px] text-[#C4B5FD] hover:bg-white/10 hover:text-white"
                  >
                    <Columns2 aria-hidden="true" className="size-3" />
                  </button>
                  <button
                    type="button"
                    aria-label={tr('Actions for {0}', node.name)}
                    onClick={(event) => {
                      event.stopPropagation()
                      openMenuAtRow(node.path, event.currentTarget)
                    }}
                    className="flex size-5 items-center justify-center rounded-[5px] text-[#C4B5FD] hover:bg-white/10 hover:text-white"
                  >
                    <MoreVertical aria-hidden="true" className="size-3" />
                  </button>
                  {onOpenGitView && (
                    <button
                      type="button"
                      aria-label="Git"
                      onClick={(event) => {
                        event.stopPropagation()
                        onOpenGitView()
                      }}
                      className="flex size-5 items-center justify-center rounded-[5px] text-[#BC93FF] hover:bg-white/10"
                    >
                      <GitBranch aria-hidden="true" className="size-3" />
                    </button>
                  )}
                </div>
              ) : (
                <>
                  {fileSize !== undefined && (
                    <span className="rounded-[5px] border border-[rgba(255,255,255,0.07)] bg-[#1A1B21] px-1.5 py-[1px] font-mono text-[10px] text-[#999BA8] tabular-nums">
                      {formatBytes(fileSize)}
                    </span>
                  )}
                  {renderGitBadge(gitChange)}
                </>
              )}
            </div>
          )}
        </li>
        {editing?.type === 'create' &&
          editing.parent === node.path &&
          createRow(editing, level + 1)}
        {expanded && loadState === 'loading' && (
          <TreeNote level={level + 1} text={tr('Loading...')} />
        )}
        {expanded && loadState === 'error' && (
          <TreeNote
            level={level + 1}
            text={tr('Could not read this folder. Collapse and expand to try again.')}
          />
        )}
        {expanded && node.kind === 'directory' && node.isTruncated && (
          <TreeNote level={level + 1} text={TRUNCATED} />
        )}
      </Fragment>
    )
  }

  const creatingAtRoot = editing?.type === 'create' && editing.parent === ''

  const body = () => {
    if (status === 'error') {
      return (
        <div role="alert" className="flex flex-col items-start gap-2 px-2">
          <p className="text-body text-error">{errorMessage}</p>
          <button
            type="button"
            onClick={() => void load()}
            className="h-control border-line bg-control text-label hover:bg-hover active:bg-pressed rounded-sm border px-3"
          >
            {tr('Try again')}
          </button>
        </div>
      )
    }
    if (status !== 'ready' && tree.length === 0) {
      return (
        <p role="status" className="text-label text-fg-secondary px-2">
          {tr('Loading project...')}
        </p>
      )
    }
    if (rows.length === 0 && !creatingAtRoot) {
      return filtering ? (
        <EmptyState
          icon={SearchX}
          title={tr('No matching files')}
          description={tr('Try another name or clear the filter.')}
        />
      ) : (
        <EmptyState
          icon={FolderOpen}
          title={tr('This folder is empty')}
          description={tr('Create a file or a folder with the buttons above.')}
        />
      )
    }
    return (
      <ul
        ref={treeRef}
        role="tree"
        aria-label={tr('{0} files', project?.name ?? 'Project')}
        onKeyDown={handleKeyDown}
        className="flex flex-col"
      >
        {creatingAtRoot && createRow(editing, 1)}
        {rows.map(renderRow)}
        {isRootTruncated && <TreeNote level={1} text={TRUNCATED} />}
      </ul>
    )
  }

  const message = notice || storeNotice

  return (
    <div className="flex h-full min-h-0 w-full flex-col">
      {/* Search bar + inline compact filter chips (*.tsx, src/, git) */}
      <div className="flex shrink-0 flex-col gap-2 px-3 pb-2">
        <div className="flex h-9 items-center gap-1.5 rounded-[9px] border border-[rgba(255,255,255,0.08)] bg-[#16171E] px-2.5 focus-within:border-[#BC93FF]/50">
          <Search aria-hidden="true" className="size-3.5 shrink-0 text-[#727885]" />
          <input
            type="search"
            value={query}
            aria-label={tr('Filter files by name')}
            placeholder={tr('Search')}
            spellCheck={false}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && query !== '') {
                event.preventDefault()
                setQuery('')
              } else if (event.key === 'ArrowDown') {
                event.preventDefault()
                focusRow(rows[0])
              }
            }}
            className="min-w-0 flex-1 bg-transparent text-[12.5px] text-[#F4F4F6] placeholder:text-[#727885] outline-none"
          />
          <button
            type="button"
            onClick={() => useShellStore.getState().openPalette('files')}
            title={shortcutLabel('Ctrl+P')}
            className="hidden shrink-0 rounded-[4px] border border-[rgba(255,255,255,0.1)] bg-[#111216] px-1 py-[1px] font-mono text-[9.5px] text-[#727885] hover:text-[#E4E6EB] sm:inline-flex"
          >
            {shortcutLabel('Ctrl+P')}
          </button>
        </div>

        {/* Compact Filter Chips: *.tsx | src/ | git */}
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              {
                id: 'tsx',
                label: '*.tsx',
                activeCls: 'border-[#38BDF8]/50 bg-[#38BDF8]/15 text-[#7DD3FC]',
              },
              {
                id: 'src',
                label: 'src/',
                activeCls: 'border-[#4ADE80]/50 bg-[#4ADE80]/15 text-[#86EFAC]',
              },
              {
                id: 'git',
                label: 'git',
                activeCls: 'border-[#FB923C]/50 bg-[#FB923C]/15 text-[#FDBA74]',
              },
            ] as const
          ).map((chip) => {
            const on = activeChips.includes(chip.id)
            return (
              <button
                key={chip.id}
                type="button"
                aria-pressed={on}
                onClick={() => toggleChip(chip.id)}
                className={cx(
                  'rounded-[6px] border px-2 py-0.5 font-mono text-[10.5px] font-medium transition-colors duration-150',
                  on
                    ? chip.activeCls
                    : 'border-[rgba(255,255,255,0.08)] bg-[#1A1B21] text-[#999BA8] hover:border-[rgba(255,255,255,0.16)] hover:text-[#F4F4F6]',
                )}
              >
                {chip.label}
              </button>
            )
          })}
        </div>

        {/* Action Row: New File | New Folder | Collapse all */}
        <div className="flex items-center justify-between gap-1 border-b border-[rgba(255,255,255,0.06)] pb-2 text-[11px] text-[#999BA8]">
          <button
            type="button"
            onClick={() => createInSelection('file')}
            className="inline-flex items-center gap-1 rounded-[6px] px-1.5 py-1 transition-colors hover:bg-[#1A1B21] hover:text-[#F4F4F6]"
          >
            <FilePlus aria-hidden="true" className="size-3.5 shrink-0" />
            <span className="truncate">{tr('New File')}</span>
          </button>
          <button
            type="button"
            onClick={() => createInSelection('directory')}
            className="inline-flex items-center gap-1 rounded-[6px] px-1.5 py-1 transition-colors hover:bg-[#1A1B21] hover:text-[#F4F4F6]"
          >
            <FolderPlus aria-hidden="true" className="size-3.5 shrink-0" />
            <span className="truncate">{tr('New Folder')}</span>
          </button>
          <button
            type="button"
            onClick={collapseAll}
            className="inline-flex items-center gap-1 rounded-[6px] px-1.5 py-1 transition-colors hover:bg-[#1A1B21] hover:text-[#F4F4F6]"
          >
            <ChevronsDownUp aria-hidden="true" className="size-3.5 shrink-0" />
            <span className="truncate">{tr('Collapse all')}</span>
          </button>
        </div>
      </div>

      {/* Scrollable File Tree */}
      <div
        className="panel-thin-scroll min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-2.5 pb-2"
        onClick={() => {
          if (live) select(null)
        }}
        onContextMenu={(event) => {
          if (live) handleContextMenu(event, null)
        }}
      >
        {body()}
      </div>

      {/* Notice bar (if any) */}
      <div
        className={cx(
          'flex shrink-0 items-start gap-1',
          message ? 'border-line border-t px-3 py-2' : 'sr-only',
        )}
      >
        <p role="status" className="text-label text-fg-secondary min-w-0 flex-1">
          {message}
        </p>
        {message && (
          <IconButton
            label={tr('Dismiss message')}
            icon={X}
            onClick={() => {
              if (notice) setNotice('')
              else useWorkspaceStore.getState().dismissNotice()
            }}
          />
        )}
      </div>

      {/* Bottom Docked Card: Project outline */}
      {showOutline ? (
        <OutlineCard onClose={() => setShowOutline(false)} />
      ) : (
        <div className="shrink-0 border-t border-[rgba(255,255,255,0.06)] px-3 py-1.5">
          <button
            type="button"
            onClick={() => setShowOutline(true)}
            className="text-[11px] font-medium text-[#999BA8] transition-colors hover:text-[#F4F4F6]"
          >
            + {tr('Project outline')}
          </button>
        </div>
      )}

      {menu && (menu.path === null || menuRow) && (
        <ContextMenu
          label={menuRow ? tr('Actions for {0}', menuRow.node.name) : tr('Actions for the folder')}
          x={menu.x}
          y={menu.y}
          items={menuItems(menuRow)}
          disabledReason={menuReason()}
          onClose={closeMenu}
        />
      )}
    </div>
  )
}
