import { useAiStore } from '../../state/aiStore'
import { ClearHistoryButton, HistoryNote } from './controls'
import { tr } from '../../i18n/tr'

/** Popover content: recent prompts. Choosing one copies it into the prompt field. */
export function HistoryMenu({ close }: { readonly close: () => void }) {
  const history = useAiStore((state) => state.promptHistory)
  const reuse = useAiStore((state) => state.reusePrompt)

  if (history.length === 0) {
    return (
      <>
        <p className="text-label text-fg-secondary px-1">{tr('No prompts yet.')}</p>
        <HistoryNote />
      </>
    )
  }
  return (
    <>
      <HistoryNote />
      <ClearHistoryButton onCleared={close} />
      <ul className="flex shrink-0 flex-col">
        {history.slice(0, 10).map((entry) => (
          <li key={entry.id}>
            <button
              type="button"
              title={entry.text}
              onClick={() => {
                close()
                reuse(entry.text)
              }}
              className="text-label text-fg hover:bg-hover active:bg-pressed block w-full truncate rounded-xs px-1.5 py-1 text-left"
            >
              {entry.text}
            </button>
          </li>
        ))}
      </ul>
    </>
  )
}
