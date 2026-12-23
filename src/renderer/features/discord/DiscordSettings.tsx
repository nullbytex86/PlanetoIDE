import type { DiscordStatus } from '@shared/discord'
import type { AppSettings } from '@shared/types'
import { useEffect, useState, type ComponentType, type ReactNode } from 'react'
import { tr } from '../../i18n/tr'
import { planeto } from '../../services/planeto'
import { useSettingsStore } from '../../state/settingsStore'

type DiscordOption = Exclude<keyof AppSettings['discord'], 'enabled'>

const OPTIONS: readonly {
  readonly key: DiscordOption
  readonly title: string
  readonly description: string
}[] = [
  {
    key: 'shareProject',
    title: 'Project name',
    description: 'Name of the open folder.',
  },
  {
    key: 'shareFile',
    title: 'File name',
    description: 'Name of the edited file, never its path or content.',
  },
  {
    key: 'showLanguage',
    title: 'Programming language',
    description: 'Icon of the language of the edited file.',
  },
  {
    key: 'showActivity',
    title: 'Current activity',
    description: 'Coding, debugging, browsing the project or using AI.',
  },
  {
    key: 'showElapsed',
    title: 'Session time',
    description:
      'Time since PlanetoIDE was started. When off, Discord itself counts from the last status change.',
  },
  {
    key: 'showAiModel',
    title: 'AI model',
    description: 'Name of the selected model, never your prompts.',
  },
  {
    key: 'shareRepository',
    title: 'Repository button',
    description:
      'Link to the repository, only when it is public. The host (e.g. GitHub) is asked without signing in. The link reveals the project name.',
  },
]

const STATUS_TEXT: Readonly<Record<DiscordStatus, string>> = {
  disabled: 'Disabled',
  waiting: 'Waiting for Discord to start',
  connected: 'Connected to Discord',
  rejected: 'Discord rejected the status',
}

function useDiscordStatus(): DiscordStatus {
  const [status, setStatus] = useState<DiscordStatus>('disabled')
  useEffect(() => {
    const api = planeto.discord
    if (!api) return
    let hasEvent = false
    const unsubscribe = api.onStatusChanged((next) => {
      hasEvent = true
      setStatus(next)
    })
    void api.getStatus().then((result) => {
      if (result.ok && !hasEvent) setStatus(result.value)
    })
    return unsubscribe
  }, [])
  return status
}

export interface DiscordSettingsProps {
  readonly Row: ComponentType<{
    readonly title: string
    readonly description?: string
    readonly control: ReactNode
  }>
  readonly Toggle: ComponentType<{
    readonly checked: boolean
    readonly label: string
    readonly onChange: (next: boolean) => void
  }>
}

export function DiscordSettings({ Row, Toggle }: DiscordSettingsProps) {
  const discord = useSettingsStore((state) => state.settings.discord)
  const updateDiscord = useSettingsStore((state) => state.updateDiscord)
  const status = useDiscordStatus()

  if (!planeto.discord) {
    return <p className="text-body text-fg-secondary">{tr('Only available in the desktop app.')}</p>
  }

  return (
    <div>
      <Row
        title={tr('Show my activity on Discord')}
        description={tr(
          'Visible to everyone who can see your Discord profile. Uses the Discord app on this computer, without signing in.',
        )}
        control={
          <Toggle
            checked={discord.enabled}
            label={tr('Show my activity on Discord')}
            onChange={(enabled) => updateDiscord({ enabled })}
          />
        }
      />
      <p role="status" className="text-label text-fg-secondary py-3">
        {tr(STATUS_TEXT[status])}
      </p>
      {discord.enabled &&
        OPTIONS.map(({ key, title, description }) => (
          <Row
            key={key}
            title={tr(title)}
            description={tr(description)}
            control={
              <Toggle
                checked={discord[key]}
                label={tr(title)}
                onChange={(next) => updateDiscord({ [key]: next })}
              />
            }
          />
        ))}
    </div>
  )
}
