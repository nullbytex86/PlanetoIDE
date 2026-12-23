import { History, Trash2 } from 'lucide-react'
import { EmptyState } from '../../components/ui/EmptyState'
import { IconButton } from '../../components/ui/IconButton'
import { useAiStore } from '../../state/aiStore'
import { HistoryNote } from './controls'
import { tr } from '../../i18n/tr'

const timeFormat = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

/** Choosing an entry copies it into the composer; it is not sent. */
export function PromptHistoryList() {
  const history = useAiStore((state) => state.promptHistory)
  const reuse = useAiStore((state) => state.reusePrompt)

  return (
    <ul className="flex flex-col gap-1">
      {history.map((entry) => (
        <li key={entry.id}>
          <button
            type="button"
            title={entry.text}
            onClick={() => reuse(entry.text)}
            className="hover:bg-hover active:bg-pressed flex w-full flex-col rounded-sm px-2.5 py-1 text-left"
          >
            <span className="text-body text-fg line-clamp-2 break-words">{entry.text}</span>
            <time
              dateTime={new Date(entry.timestamp).toISOString()}
              className="text-caption text-fg-muted"
            >
              {timeFormat.format(entry.timestamp)}
            </time>
          </button>
        </li>
      ))}
    </ul>
  )
}

export function PromptsPanel() {
  const empty = useAiStore((state) => state.promptHistory.length === 0)
  const clear = useAiStore((state) => state.clearHistory)

  if (empty) {
    return (
      <EmptyState
        icon={History}
        title={tr('No prompts yet')}
        description={tr(
          'Prompts you send appear here. They are saved on this device and can be cleared.',
        )}
      />
    )
  }
  return (
    <div className="flex h-full min-h-0 flex-col gap-1 p-3">
      <div className="flex shrink-0 items-center justify-between">
        <h3 className="text-label text-fg-muted">{tr('Prompt history')}</h3>
        <IconButton label={tr('Clear prompt history')} icon={Trash2} onClick={clear} />
      </div>
      <HistoryNote />
      <div className="min-h-0 flex-1 overflow-auto">
        <PromptHistoryList />
      </div>
    </div>
  )
}
