import type { ActivityStreamItem, LogEntry } from '@shared/types'
import { useAiStore } from '../../state/aiStore'
import { LogView } from './LogView'
import { tr } from '../../i18n/tr'

const STATUS_LABELS: Readonly<Record<ActivityStreamItem['status'], string>> = {
  pending: 'pending',
  active: tr('in progress'),
  done: 'shown',
  failed: tr('not completed'),
}

function toEntry(item: ActivityStreamItem): LogEntry {
  return {
    id: item.id,
    level: item.status === 'failed' ? 'warning' : 'info',
    text: `${item.title} [${STATUS_LABELS[item.status]}]`,
    timestamp: item.timestamp,
    source: item.source,
  }
}

/** Mirrors the events of the latest AI run held by the store; it records nothing of its own. */
export function AiLogsView() {
  const items = useAiStore((state) => state.items)
  const lastPrompt = useAiStore((state) => state.lastPrompt)
  const stopped = useAiStore((state) => state.stopped)
  const errorMessage = useAiStore((state) => state.errorMessage)

  const entries: LogEntry[] = items.map(toEntry)
  const timestamp = items[0]?.timestamp ?? 0
  if (stopped) {
    entries.push({
      id: 'ai-stopped',
      level: 'warning',
      text: tr('Demo run stopped by the user.'),
      timestamp,
      source: 'demo',
    })
  }
  if (errorMessage !== null) {
    entries.push({
      id: 'ai-error',
      level: 'error',
      text: errorMessage,
      timestamp,
      source: 'demo',
    })
  }

  return (
    <LogView title={tr('AI Logs')} entries={entries}>
      {lastPrompt === null ? (
        <p className="text-fg-secondary">
          {tr('No demo runs yet. Send a prompt to see its sample events here.')}
        </p>
      ) : (
        <p className="text-fg-secondary truncate">
          {tr('Latest demo run:')} {lastPrompt}
        </p>
      )}
      <p className="text-fg-muted text-label">{tr('No AI model is connected.')}</p>
    </LogView>
  )
}
