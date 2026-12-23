/** Help > Keyboard Shortcuts, About, and Settings & Preferences. */
import { X } from 'lucide-react'
import type { ReactNode } from 'react'
import logo from '../assets/brand/logo-small.svg'
import { IconButton } from '../components/ui/IconButton'
import { Modal } from '../components/ui/Modal'
import { AiProvidersSettings } from '../features/ai'
import { SettingsPanel } from '../features/settings'
import { useT } from '../i18n'
import { COMMANDS, isHidden } from './commands/registry'
import { useShellStore } from './commands/shellStore'
import { tr } from '../i18n/tr'

/** Shortcuts that are not commands of the registry. */
const OTHER_SHORTCUTS = [
  ['Focus the menu bar', 'Alt, F10'],
  ['Restore a maximized panel', 'Esc'],
  ['Previous or next editor tab', 'Ctrl+PageUp, Ctrl+PageDown'],
] as const

function allShortcutRows(): readonly (readonly [string, string])[] {
  return [
    ...COMMANDS.flatMap((command) =>
      command.shortcut && !isHidden(command.id)
        ? [[`${tr(command.category)}: ${command.title}`, command.shortcut] as const]
        : [],
    ),
    ...OTHER_SHORTCUTS.map(([label, keys]) => [tr(label), keys] as const),
  ]
}

function Frame(props: { readonly title: string; readonly children: ReactNode }) {
  const close = useShellStore((state) => state.closeDialog)

  return (
    <Modal label={props.title} onClose={close} className="m-auto w-[min(28rem,calc(100vw-2rem))]">
      <div className="flex max-h-[80vh] flex-col gap-3 p-4">
        <h2 className="text-heading font-semibold">{props.title}</h2>
        {props.children}
        <button
          type="button"
          data-autofocus
          onClick={close}
          className="border-line h-control text-label hover:bg-hover active:bg-pressed shrink-0 self-end rounded-sm border px-3 font-medium"
        >
          {tr('Close')}
        </button>
      </div>
    </Modal>
  )
}

function Shortcuts() {
  useT()
  const rows = allShortcutRows()

  return (
    <Frame title={tr('Keyboard Shortcuts')}>
      {/* Focusable, so that the list can be scrolled with the keyboard. */}
      <dl tabIndex={0} className="text-body min-h-0 overflow-y-auto pr-2">
        {rows.map(([name, keys]) => (
          <div key={name} className="border-line flex justify-between gap-3 border-b py-1">
            <dt className="min-w-0">{name}</dt>
            <dd className="text-fg-secondary shrink-0">{keys}</dd>
          </div>
        ))}
      </dl>
    </Frame>
  )
}

function About() {
  useT()
  const info = useShellStore((state) => state.appInfo)

  return (
    <Frame title={tr('About PlanetoIDE')}>
      <div className="flex items-center gap-3">
        <img src={logo} alt="" className="size-10" />
        <div className="text-body">
          <p className="font-semibold">PlanetoIDE</p>
          <p className="text-fg-secondary">{tr('Vibe Coding & Flow State Studio')}</p>
        </div>
      </div>
      <p className="text-label text-fg-secondary select-text">
        {info
          ? tr(
              'Version {0} · Electron {1} · {2}',
              info.version,
              info.versions.electron,
              info.platform,
            )
          : tr('Browser preview')}
      </p>
    </Frame>
  )
}

function SettingsDialog() {
  const t = useT()
  const close = useShellStore((state) => state.closeDialog)
  const category = useShellStore((state) => state.settingsCategory)
  const info = useShellStore((state) => state.appInfo)
  const aboutText = info
    ? tr(
        'Version {0} · Electron {1} · Chrome {2} · Node {3} · {4}',
        info.version,
        info.versions.electron,
        info.versions.chrome,
        info.versions.node,
        info.platform,
      )
    : tr('Browser preview')

  return (
    <Modal
      label={t('settings.title')}
      onClose={close}
      className="m-auto h-[min(40rem,85vh)] w-[min(54rem,calc(100vw-2rem))]"
    >
      <div className="flex h-full flex-col">
        <header className="border-line flex shrink-0 items-center justify-between border-b px-4 py-2.5">
          <h2 className="text-heading font-semibold">{t('settings.title')}</h2>
          <IconButton label={tr('Close settings')} icon={X} onClick={close} />
        </header>
        <div className="min-h-0 flex-1">
          <SettingsPanel
            initialCategory={category}
            aiProvidersSlot={<AiProvidersSettings />}
            aboutText={aboutText}
            shortcutsList={allShortcutRows()}
          />
        </div>
      </div>
    </Modal>
  )
}

export function ShellDialogs() {
  const dialog = useShellStore((state) => state.dialog)
  if (dialog === null) return null
  if (dialog === 'settings') return <SettingsDialog />
  return dialog === 'shortcuts' ? <Shortcuts /> : <About />
}
