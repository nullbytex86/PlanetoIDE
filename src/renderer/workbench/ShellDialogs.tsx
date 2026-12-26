/** Help > Keyboard Shortcuts, About, and Settings & Preferences. */
import { X } from 'lucide-react'
import type { ReactNode } from 'react'
import { IconButton } from '../components/ui/IconButton'
import { Modal } from '../components/ui/Modal'
import { AiProvidersSettings } from '../features/ai'
import { NewProjectDialog } from '../features/mobile/NewProjectDialog'
import { SettingsPanel } from '../features/settings'
import { AboutDetails } from '../features/settings/AboutDetails'
import { WhatsNewDialog } from '../features/updates/WhatsNewDialog'
import { useT } from '../i18n'
import { isMac, shortcutLabel } from '../platform'
import { COMMANDS, isHidden } from './commands/registry'
import { useShellStore } from './commands/shellStore'
import { tr } from '../i18n/tr'

/** Shortcuts that are not commands of the registry. */
const OTHER_SHORTCUTS = [
  ['Focus the menu bar', isMac ? 'F10' : 'Alt, F10'],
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
    ...OTHER_SHORTCUTS.map(([label, keys]) => [tr(label), shortcutLabel(keys)] as const),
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

  return (
    <Frame title={tr('About PlanetoIDE')}>
      <AboutDetails />
    </Frame>
  )
}

function SettingsDialog() {
  const t = useT()
  const close = useShellStore((state) => state.closeDialog)
  const category = useShellStore((state) => state.settingsCategory)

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
            shortcutsList={allShortcutRows()}
          />
        </div>
      </div>
    </Modal>
  )
}

function CurrentDialog() {
  const dialog = useShellStore((state) => state.dialog)
  if (dialog === null) return null
  if (dialog === 'settings') return <SettingsDialog />
  if (dialog === 'newProject') return <NewProjectDialog />
  return dialog === 'shortcuts' ? <Shortcuts /> : <About />
}

export function ShellDialogs() {
  return (
    <>
      <CurrentDialog />
      <WhatsNewDialog />
    </>
  )
}
