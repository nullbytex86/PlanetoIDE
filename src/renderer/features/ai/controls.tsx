/** Pieces shared by the composer and the AI sidebar panel. */
import { cx } from '../../components/ui/cx'
import { HISTORY_LIMIT, HISTORY_TEXT_LIMIT, useAiStore } from '../../state/aiStore'
import { tr } from '../../i18n/tr'

export function ModelSelect({ className }: { readonly className?: string }) {
  const models = useAiStore((state) => state.models)
  const status = useAiStore((state) => state.modelsStatus)
  const selected = useAiStore((state) => state.selectedModelId)
  const select = useAiStore((state) => state.selectModel)

  return (
    <select
      aria-label={tr('AI model')}
      value={selected ?? ''}
      disabled={status !== 'ready' || models.length === 0}
      onChange={(event) => select(event.target.value)}
      className={cx(
        'h-control border-line bg-input text-label text-fg disabled:opacity-disabled min-w-0 rounded-sm border px-1.5',
        className,
      )}
    >
      {models.length === 0 && (
        <option value="">{status === 'loading' ? tr('Loading models') : tr('No models')}</option>
      )}
      {models.map((model) => (
        <option key={model.id} value={model.id}>
          {model.label}
        </option>
      ))}
    </select>
  )
}

export function ContextOptions() {
  const options = useAiStore((state) => state.contextOptions)
  const selected = useAiStore((state) => state.selectedContextIds)
  const toggle = useAiStore((state) => state.toggleContext)

  return (
    <fieldset className="flex flex-col gap-1">
      <legend className="sr-only">{tr('Project context')}</legend>
      {options.map((option) => (
        <label
          key={option.id}
          className="text-label text-fg hover:bg-hover flex h-6 items-center gap-2 rounded-xs px-1"
        >
          <input
            type="checkbox"
            checked={selected.includes(option.id)}
            onChange={() => toggle(option.id)}
            className="accent-accent-purple"
          />
          {option.label}
        </label>
      ))}
      <p className="text-caption text-fg-secondary px-1">
        {tr('Demo: your selection is not read or sent.')}
      </p>
    </fieldset>
  )
}

/** Tells the user where prompt history is kept. Shown wherever the history is. */
export function HistoryNote() {
  return (
    <p className="text-caption text-fg-secondary px-1">
      {tr('Prompts are saved on this device as plain text (last')} {HISTORY_LIMIT}
      {tr(', up to')} {HISTORY_TEXT_LIMIT.toLocaleString('en-US')}{' '}
      {tr('characters each). You can clear them.')}
    </p>
  )
}

export function ClearHistoryButton({ onCleared }: { readonly onCleared?: () => void }) {
  const clear = useAiStore((state) => state.clearHistory)
  return (
    <button
      type="button"
      onClick={() => {
        clear()
        onCleared?.()
      }}
      className="text-label text-accent-purple-soft hover:bg-hover active:bg-pressed self-start rounded-xs px-1 underline"
    >
      {tr('Clear history')}
    </button>
  )
}
