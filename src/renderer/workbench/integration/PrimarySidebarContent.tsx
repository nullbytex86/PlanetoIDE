import {
  Clock,
  FolderOpen,
  FolderTree,
  GitBranch,
  MoreHorizontal,
  Network,
  RefreshCw,
} from 'lucide-react'
import { useCallback, useRef, useState } from 'react'
import { cx } from '../../components/ui/cx'
import { IconButton } from '../../components/ui/IconButton'
import { AccountPanel } from '../../features/account/AccountPanel'
import { ContextMenu, type ContextMenuItem } from '../../features/explorer/ContextMenu'
import { ExplorerPanel } from '../../features/explorer/ExplorerPanel'
import { FileTypeIcon } from '../../features/explorer/FileTypeIcon'
import { SourceControlPanel } from '../../features/git'
import { ProjectMapTree } from '../../features/map'
import { SettingsPanel } from '../../features/settings'
import { SkillsPanel } from '../../features/skills'
import { TasksSidebar } from '../../features/tasks'
import { HubSectionPanel } from '../../features/workspace/HubSectionPanel'
import { SearchPanel } from '../../features/workspace/SearchPanel'
import { useT } from '../../i18n'
import { tr } from '../../i18n/tr'
import { useWorkspaceStore } from '../../state/workspaceStore'
import { useShellStore } from '../commands/shellStore'
import { PrimarySidebarPlaceholder } from '../placeholders'
import type { PrimarySidebarContentProps } from '../slots'
import { useProject } from '../useProject'
import { revealEditor } from './navigation'

type ExplorerTabId = 'tree' | 'deps' | 'recent' | 'git'

function RecentView({ onFileOpened }: { readonly onFileOpened?: () => void }) {
  const openDocuments = useWorkspaceStore((state) => state.openDocuments)
  const activeDocumentPath = useWorkspaceStore((state) => state.activeDocumentPath)
  const recentFolders = useWorkspaceStore((state) => state.recentFolders)
  const openDocument = useWorkspaceStore((state) => state.openDocument)
  const openRecent = useWorkspaceStore((state) => state.openRecent)

  return (
    <div className="panel-thin-scroll flex h-full min-h-0 flex-col gap-4 overflow-y-auto px-3 py-3">
      <div>
        <p className="mb-1.5 text-[11px] font-medium text-[#999BA8]">{tr('Open files')}</p>
        {openDocuments.length > 0 ? (
          <ul className="flex flex-col gap-1">
            {openDocuments.map((doc) => {
              const active = doc.path === activeDocumentPath
              return (
                <li key={doc.path}>
                  <button
                    type="button"
                    onClick={() => {
                      void openDocument(doc.path).then((res) => {
                        if (res.ok) onFileOpened?.()
                      })
                    }}
                    className={cx(
                      'flex w-full items-center gap-2 rounded-[8px] border px-2.5 py-1.5 text-left text-[12.5px] transition-colors',
                      active
                        ? 'border-[#BC93FF]/40 bg-[#BC93FF]/10 text-[#F4F4F6]'
                        : 'border-transparent text-[#C4C8D4] hover:bg-[#1A1B21] hover:text-[#F4F4F6]',
                    )}
                  >
                    <FileTypeIcon name={doc.name} />
                    <span className="min-w-0 flex-1 truncate">{doc.name}</span>
                    <span className="text-[10.5px] text-[#727885]">{doc.path}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="text-[12px] text-[#727885]">{tr('No file open')}</p>
        )}
      </div>

      {recentFolders.length > 0 && (
        <div>
          <p className="mb-1.5 text-[11px] font-medium text-[#999BA8]">{tr('Recent Folders')}</p>
          <ul className="flex flex-col gap-1">
            {recentFolders.map((folder) => (
              <li key={folder.id}>
                <button
                  type="button"
                  onClick={() => void openRecent(folder.id)}
                  className="flex w-full items-center gap-2 rounded-[8px] px-2.5 py-1.5 text-left text-[12.5px] text-[#C4C8D4] transition-colors hover:bg-[#1A1B21] hover:text-[#F4F4F6]"
                >
                  <FolderOpen aria-hidden="true" className="size-3.5 shrink-0 text-[#38BDF8]" />
                  <span className="min-w-0 flex-1 truncate">{folder.name}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

function ExplorerWithMap() {
  const t = useT()
  const project = useProject()
  const recentFolders = useWorkspaceStore((state) => state.recentFolders)
  const [view, setView] = useState<ExplorerTabId>('tree')
  const [menu, setMenu] = useState<{ readonly x: number; readonly y: number } | null>(null)
  const menuBtnRef = useRef<HTMLSpanElement>(null)

  const live = project.source === 'live'

  const closeMenu = useCallback((restoreFocus: boolean) => {
    setMenu(null)
    if (restoreFocus) menuBtnRef.current?.querySelector('button')?.focus()
  }, [])

  const openMenu = () => {
    const rect = menuBtnRef.current?.getBoundingClientRect()
    if (rect) setMenu({ x: rect.left, y: rect.bottom + 4 })
  }

  const menuItems: ContextMenuItem[] = [
    {
      label: tr('Open Folder...'),
      onSelect: () => void useWorkspaceStore.getState().openFolder(),
    },
    ...(recentFolders.slice(0, 4).map((folder) => ({
      id: folder.id,
      label: folder.name,
      detail: folder.parentName,
      onSelect: () => void useWorkspaceStore.getState().openRecent(folder.id),
    })) as ContextMenuItem[]),
    ...(live
      ? [
          {
            id: 'close-folder',
            label: tr('Close Folder'),
            onSelect: () => void useWorkspaceStore.getState().closeFolder(),
          },
        ]
      : []),
  ]

  const tabs: readonly {
    readonly id: ExplorerTabId
    readonly label: string
    readonly icon: typeof FolderTree
  }[] = [
    { id: 'tree', label: tr('Tree'), icon: FolderTree },
    { id: 'deps', label: tr('Dependencies'), icon: Network },
    { id: 'recent', label: tr('Recent'), icon: Clock },
    { id: 'git', label: 'Git', icon: GitBranch },
  ]

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#111216]">
      {/* Header: Eksplorator + Workspace: Demo + Refresh & Menu icons */}
      <header className="flex shrink-0 items-start justify-between gap-2 px-3.5 pt-3 pb-2.5">
        <div className="min-w-0">
          <h2 className="truncate text-[15px] leading-5 font-semibold tracking-tight text-[#F4F4F6]">
            {t('activity.explorer')}
          </h2>
          <p className="mt-1 flex items-center gap-1.5 text-[11.5px] text-[#999BA8]">
            <span className="truncate">
              {project.source === 'demo' ? tr('Workspace:') : project.name}
            </span>
            {project.source === 'demo' && (
              <span className="rounded-[5px] border border-[rgba(255,255,255,0.1)] bg-[#1A1B21] px-1.5 py-[1px] text-[10px] font-medium text-[#E4E6EB]">
                Demo
              </span>
            )}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-0.5 pt-0.5">
          <IconButton
            label={tr('Refresh')}
            tooltip={tr('Refresh')}
            icon={RefreshCw}
            onClick={() => void useWorkspaceStore.getState().refresh()}
            className="size-7 rounded-[7px] text-[#999BA8] hover:bg-[#1A1B21] hover:text-[#F4F4F6]"
          />
          <span ref={menuBtnRef} className="inline-flex">
            <IconButton
              label={tr('File actions')}
              tooltip={tr('File actions')}
              icon={MoreHorizontal}
              aria-haspopup="menu"
              aria-expanded={menu !== null}
              onClick={openMenu}
              className="size-7 rounded-[7px] text-[#999BA8] hover:bg-[#1A1B21] hover:text-[#F4F4F6]"
            />
          </span>
        </div>
      </header>

      {/* Segmented Pills: Tree | Dependencies | Recent | Git */}
      <div className="shrink-0 px-3 pb-2.5">
        <div
          role="tablist"
          aria-label={tr('Explorer views')}
          className="flex items-center justify-between gap-0.5 rounded-[9px] border border-[rgba(255,255,255,0.08)] bg-[#16171E] p-[3px]"
        >
          {tabs.map(({ id, label, icon: Icon }) => {
            const active = view === id
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setView(id)}
                className={cx(
                  'flex h-7 shrink-0 items-center justify-center gap-1 rounded-[7px] px-2 text-[11px] font-medium whitespace-nowrap transition-all duration-150 outline-none',
                  active
                    ? 'border border-[#BC93FF]/30 bg-[#222430] text-[#F4F4F6] shadow-xs'
                    : 'border border-transparent text-[#999BA8] hover:text-[#E4E6EB]',
                )}
              >
                <Icon
                  aria-hidden="true"
                  className={cx('size-3 shrink-0', active ? 'text-[#BC93FF]' : 'text-[#727885]')}
                />
                <span>{label}</span>
              </button>
            )
          })}
        </div>
      </div>

      {/* View body */}
      <div className="min-h-0 flex-1 overflow-hidden">
        {view === 'tree' && (
          <ExplorerPanel onFileOpened={revealEditor} onOpenGitView={() => setView('git')} />
        )}
        {view === 'deps' && <ProjectMapTree onFileOpened={revealEditor} />}
        {view === 'recent' && <RecentView onFileOpened={revealEditor} />}
        {view === 'git' && <SourceControlPanel onChangeOpened={revealEditor} />}
      </div>

      {menu && (
        <ContextMenu
          label={tr('File actions')}
          x={menu.x}
          y={menu.y}
          items={menuItems}
          disabledReason=""
          onClose={closeMenu}
        />
      )}
    </div>
  )
}

export function PrimarySidebarContent({ activity, hubSection }: PrimarySidebarContentProps) {
  switch (activity) {
    case 'hub':
      return <HubSectionPanel section={hubSection} onFileOpened={revealEditor} />
    case 'explorer':
      return <ExplorerWithMap />
    case 'search':
      return <SearchPanel onResultOpened={revealEditor} />
    case 'source-control':
      return <SourceControlPanel onChangeOpened={revealEditor} />
    case 'tasks':
      return <TasksSidebar />
    case 'skills':
      return <SkillsPanel />
    case 'settings':
      return (
        <SettingsPanel
          compact
          onOpenFull={() => useShellStore.getState().openSettings('general')}
        />
      )
    case 'account':
      return (
        <div className="panel-thin-scroll h-full overflow-y-auto p-3">
          <AccountPanel />
        </div>
      )
    case 'debug':
    case 'extensions':
      return <PrimarySidebarPlaceholder activity={activity} hubSection={hubSection} />
  }
}
