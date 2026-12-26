import { ArrowLeft, ArrowRight, Search, type LucideIcon } from 'lucide-react'
import logo from '../../assets/brand/logo-small.svg'
import { IconButton } from '../../components/ui/IconButton'
import { cx } from '../../components/ui/cx'
import { useT } from '../../i18n'
import { isMac, shortcutLabel } from '../../platform'
import { canGo, useNavigationStore } from '../../state/navigationStore'
import { useShellStore } from '../commands/shellStore'
import { WindowControls } from '../WindowControls'
import { Menubar } from './Menubar'
import { NotificationBell } from './NotificationBell'
import { tr } from '../../i18n/tr'

function HistoryButton(props: {
  readonly direction: -1 | 1
  readonly label: string
  readonly shortcut: string
  readonly icon: LucideIcon
}) {
  useT()
  const { direction, label, shortcut, icon } = props
  const available = useNavigationStore((state) => canGo(state, direction))
  const unavailable = tr('No {0} location', direction === -1 ? tr('earlier') : tr('later'))

  return (
    <IconButton
      label={label}
      tooltip={available ? `${label} (${shortcutLabel(shortcut)})` : `${label}: ${unavailable}`}
      icon={icon}
      aria-disabled={!available || undefined}
      aria-description={!available ? unavailable : undefined}
      className="app-no-drag aria-disabled:opacity-disabled aria-disabled:hover:bg-transparent"
      onClick={() => void useNavigationStore.getState().go(direction)}
    />
  )
}

function SearchField() {
  const t = useT()
  const openPalette = useShellStore((state) => state.openPalette)

  return (
    <button
      type="button"
      aria-haspopup="dialog"
      aria-keyshortcuts={isMac ? 'Meta+P' : 'Control+P'}
      onClick={() => openPalette('files')}
      className="app-no-drag border-line bg-input text-label text-fg-muted hover:border-line-strong hover:text-fg focus-visible:shadow-focus-inset flex h-6 w-full max-w-md min-w-50 items-center gap-2 rounded-sm border px-2.5 outline-none"
    >
      <Search aria-hidden="true" className="size-icon-sm shrink-0" />
      <span className="min-w-0 flex-1 truncate text-left">{t('topbar.searchPlaceholder')}</span>
    </button>
  )
}

export function TopBar() {
  useT()
  return (
    <header className="app-drag h-titlebar bg-titlebar border-line z-titlebar relative flex shrink-0 items-center gap-2 border-b">
      {/* macOS draws its own window buttons on the left. */}
      <div className={cx('flex h-full shrink-0 items-center gap-1', isMac ? 'pl-20' : 'pl-3')}>
        <img src={logo} alt="" className="size-icon-md mr-1" />
        <Menubar />
      </div>
      <div className="flex min-w-0 flex-1 items-center justify-center gap-1">
        <HistoryButton direction={-1} label={tr('Back')} shortcut="Alt+Left" icon={ArrowLeft} />
        <HistoryButton direction={1} label={tr('Forward')} shortcut="Alt+Right" icon={ArrowRight} />
        <SearchField />
      </div>
      <div className="flex h-full shrink-0 items-center">
        <NotificationBell />
        <WindowControls />
      </div>
    </header>
  )
}
