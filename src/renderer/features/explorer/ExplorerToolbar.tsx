import type { RecentFolder } from '@shared/types'
import { FilePlus, FolderOpen, FolderPlus, History, RefreshCw, type LucideIcon } from 'lucide-react'
import { useCallback, useId, useRef, useState } from 'react'
import { IconButton } from '../../components/ui/IconButton'
import { ContextMenu, type ContextMenuItem } from './ContextMenu'
import { tr } from '../../i18n/tr'

interface ToolButtonProps {
  readonly label: string
  readonly icon: LucideIcon
  /** Why the button does nothing; `null` when it works. */
  readonly unavailable?: string | null
  readonly onClick: () => void
}

/** `aria-disabled` keeps the button focusable, so that its reason can be read. */
function ToolButton({ label, icon, unavailable = null, onClick }: ToolButtonProps) {
  const reasonId = useId()
  return (
    <>
      <IconButton
        label={label}
        icon={icon}
        tooltip={unavailable === null ? label : `${label}: ${unavailable}`}
        aria-disabled={unavailable !== null || undefined}
        aria-describedby={unavailable === null ? undefined : reasonId}
        onClick={unavailable === null ? onClick : undefined}
        className="aria-disabled:opacity-disabled aria-disabled:cursor-default aria-disabled:hover:bg-transparent"
      />
      {unavailable !== null && (
        <span id={reasonId} className="sr-only">
          {unavailable}
        </span>
      )}
    </>
  )
}

interface ExplorerToolbarProps {
  /** Why files cannot be changed here; `null` for an open folder. */
  readonly readOnlyReason: string | null
  /** `false` in the browser, which has no folders to list. */
  readonly showRecent: boolean
  readonly recentFolders: readonly RecentFolder[]
  readonly onNewFile: () => void
  readonly onNewFolder: () => void
  readonly onRefresh: () => void
  readonly onOpenFolder: () => void
  readonly onOpenRecent: (recentId: string) => void
  /** Absent when no folder is open. */
  readonly onCloseFolder?: () => void
}

export function ExplorerToolbar(props: ExplorerToolbarProps) {
  const { readOnlyReason, recentFolders, onOpenRecent, onCloseFolder } = props
  const [menu, setMenu] = useState<{ readonly x: number; readonly y: number } | null>(null)
  const recentRef = useRef<HTMLSpanElement>(null)

  const closeMenu = useCallback((restoreFocus: boolean) => {
    setMenu(null)
    if (restoreFocus) recentRef.current?.querySelector('button')?.focus()
  }, [])

  const openRecentMenu = () => {
    const rect = recentRef.current?.getBoundingClientRect()
    if (rect) setMenu({ x: rect.left, y: rect.bottom })
  }

  const items: ContextMenuItem[] = [
    ...(recentFolders.length === 0
      ? [{ label: tr('No recent folders') }]
      : recentFolders.map((folder) => ({
          id: folder.id,
          label: folder.name,
          detail: folder.parentName,
          onSelect: () => onOpenRecent(folder.id),
        }))),
    ...(onCloseFolder
      ? [{ id: 'close-folder', label: tr('Close Folder'), onSelect: onCloseFolder }]
      : []),
  ]

  return (
    <div
      role="group"
      aria-label={tr('File actions')}
      className="flex flex-wrap items-center gap-0.5"
    >
      <ToolButton
        label={tr('New File')}
        icon={FilePlus}
        unavailable={readOnlyReason}
        onClick={props.onNewFile}
      />
      <ToolButton
        label={tr('New Folder')}
        icon={FolderPlus}
        unavailable={readOnlyReason}
        onClick={props.onNewFolder}
      />
      <ToolButton
        label={tr('Refresh')}
        icon={RefreshCw}
        unavailable={readOnlyReason}
        onClick={props.onRefresh}
      />
      <ToolButton label={tr('Open Folder')} icon={FolderOpen} onClick={props.onOpenFolder} />
      {props.showRecent && (
        <span ref={recentRef} className="inline-flex">
          <IconButton
            label={tr('Recent Folders')}
            icon={History}
            aria-haspopup="menu"
            aria-expanded={menu !== null}
            onClick={openRecentMenu}
          />
        </span>
      )}
      {menu && (
        <ContextMenu
          label={tr('Recent folders')}
          x={menu.x}
          y={menu.y}
          items={items}
          disabledReason={tr('Folders you open are listed here.')}
          onClose={closeMenu}
        />
      )}
    </div>
  )
}
