import { AI_WORK_MODES, type AiWorkMode } from '@shared/ai'
import { cx } from '../../components/ui/cx'
import { tr } from '../../i18n/tr'
import { useAiProvidersStore } from '../../state/aiProvidersStore'

const LABELS: Readonly<Record<AiWorkMode, string>> = {
  ask: 'Ask',
  plan: 'Plan',
  edit: 'Edit',
  agent: 'Agent',
  review: 'Review',
}

/** How the assistant treats the next request. */
export function WorkModeSelector() {
  const workMode = useAiProvidersStore((state) => state.workMode)
  const setWorkMode = useAiProvidersStore((state) => state.setWorkMode)

  return (
    <div role="group" aria-label={tr('AI work mode')} className="flex shrink-0 gap-0.5">
      {AI_WORK_MODES.map((mode) => (
        <button
          key={mode}
          type="button"
          aria-pressed={workMode === mode}
          onClick={() => setWorkMode(mode)}
          className={cx(
            'text-caption rounded-xs px-1.5 py-0.5 uppercase outline-none',
            workMode === mode
              ? 'bg-accent-fill text-fg font-semibold'
              : 'text-fg-muted hover:text-fg',
          )}
        >
          {tr(LABELS[mode])}
        </button>
      ))}
    </div>
  )
}
