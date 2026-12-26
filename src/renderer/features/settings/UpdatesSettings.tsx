import { FolderOpen } from 'lucide-react'
import { useEffect, type ComponentType, type ReactNode } from 'react'
import type { UpdateChannel } from '@shared/updates'
import { tr } from '../../i18n/tr'
import { useSettingsStore } from '../../state/settingsStore'
import { useUpdatesStore } from '../../state/updatesStore'
import { formatDate } from '../updates/format'
import { ReleaseHistory } from '../updates/ReleaseHistory'
import { ActionButton, UpdateCard } from '../updates/UpdateCard'

interface UpdatesSettingsProps {
  readonly Row: ComponentType<{ title: string; description?: string; control: ReactNode }>
  readonly Toggle: ComponentType<{
    checked: boolean
    label: string
    onChange: (next: boolean) => void
  }>
  readonly selectClass: string
}

export function UpdatesSettings({ Row, Toggle, selectClass }: UpdatesSettingsProps) {
  const locale = useSettingsStore((store) => store.settings.general.language)
  const state = useUpdatesStore((store) => store.state)
  const { load, setPreferences, openLogs } = useUpdatesStore.getState()
  const { preferences, history } = state

  useEffect(() => {
    void load()
  }, [load])

  const toggle = (key: 'autoCheck' | 'autoDownload' | 'installOnQuit', title: string) => (
    <Row
      title={title}
      control={
        <Toggle
          checked={preferences[key]}
          label={title}
          onChange={(next) => void setPreferences({ [key]: next })}
        />
      }
    />
  )

  const outcome = {
    installed: tr('Installed'),
    failed: tr('Failed'),
    'rolled-back': tr('Rolled back'),
  }

  return (
    <div className="flex flex-col py-1">
      <Row
        title={tr('Current version')}
        control={<span className="text-body text-fg-secondary">{state.currentVersion}</span>}
      />
      <Row
        title={tr('Last checked')}
        control={
          <span className="text-body text-fg-secondary">
            {state.lastCheckedAt ? formatDate(state.lastCheckedAt, locale, true) : tr('Never')}
          </span>
        }
      />
      <div className="py-3">
        <UpdateCard />
      </div>
      {toggle('autoCheck', tr('Check for updates automatically'))}
      {!state.manual && (
        <>
          {toggle('autoDownload', tr('Download updates automatically'))}
          {toggle('installOnQuit', tr('Install on quit'))}
        </>
      )}
      <Row
        title={tr('Update channel')}
        description={tr('Beta releases arrive earlier and may be unstable.')}
        control={
          <select
            aria-label={tr('Update channel')}
            value={preferences.channel}
            onChange={(event) =>
              void setPreferences({ channel: event.target.value as UpdateChannel })
            }
            className={selectClass}
          >
            <option value="stable">{tr('Stable')}</option>
            <option value="beta">{tr('Beta')}</option>
          </select>
        }
      />
      <div className="border-line border-b py-3">
        <p className="text-body text-fg font-medium">{tr('Update history')}</p>
        {history.length === 0 ? (
          <p className="text-label text-fg-secondary mt-1">{tr('No updates yet.')}</p>
        ) : (
          <ul className="text-label text-fg-secondary mt-1 space-y-1">
            {history.map((entry) => (
              <li key={`${entry.at}-${entry.to}`} className="flex justify-between gap-3">
                <span>
                  {entry.from} → {entry.to} · {outcome[entry.outcome]}
                </span>
                <span className="shrink-0">{formatDate(entry.at, locale, true)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="border-line border-b py-3">
        <p className="text-body text-fg mb-1 font-medium">{tr('Release history')}</p>
        <ReleaseHistory />
      </div>
      <div className="flex py-3">
        <ActionButton
          icon={FolderOpen}
          label={tr('Open updater logs')}
          onClick={() => void openLogs()}
        />
      </div>
    </div>
  )
}
