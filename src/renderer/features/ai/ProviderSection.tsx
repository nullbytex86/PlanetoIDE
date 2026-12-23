import {
  Bot,
  ChevronDown,
  ChevronRight,
  FlaskConical,
  Gem,
  KeyRound,
  MessageSquare,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useId, useState } from 'react'
import { cx } from '../../components/ui/cx'
import { useAiProvidersStore } from '../../state/aiProvidersStore'
import { useAiStore } from '../../state/aiStore'
import { ModelSelect } from './controls'
import { tr } from '../../i18n/tr'

const UNCONNECTED_FALLBACK: readonly { readonly name: string; readonly icon: LucideIcon }[] = [
  { name: 'Claude', icon: Bot },
  { name: 'ChatGPT', icon: MessageSquare },
  { name: 'Gemini', icon: Gem },
  { name: 'Bring Your Own Key', icon: KeyRound },
]

/** Short windows start collapsed, so that the reply stays near the prompt. */
function startsOpen(): boolean {
  return typeof window.matchMedia !== 'function' || window.matchMedia('(min-height: 821px)').matches
}

export function ProviderSection() {
  const providerLabel = useAiStore((state) => state.providerLabel)
  const providers = useAiProvidersStore((state) => state.providers)
  const activeProvider = useAiProvidersStore((state) => state.activeProvider)
  const setActiveProvider = useAiProvidersStore((state) => state.setActiveProvider)
  const modelsByProvider = useAiProvidersStore((state) => state.modelsByProvider)
  const selectedLiveModel = useAiProvidersStore((state) => state.selectedLiveModel)
  const setSelectedLiveModel = useAiProvidersStore((state) => state.setSelectedLiveModel)
  const loadProviders = useAiProvidersStore((state) => state.loadProviders)

  const [open, setOpen] = useState(startsOpen)
  const headingId = useId()
  const bodyId = useId()
  const Chevron = open ? ChevronDown : ChevronRight

  useEffect(() => {
    void loadProviders()
  }, [loadProviders])

  const connectedProviders = providers.filter((p) => p.connected)
  const activeMeta =
    activeProvider === 'demo' ? null : (providers.find((p) => p.id === activeProvider) ?? null)
  const activeModels = activeProvider === 'demo' ? [] : (modelsByProvider[activeProvider] ?? [])

  return (
    <section aria-labelledby={headingId} className="border-line bg-card rounded-md border">
      <h3 id={headingId} className="text-label font-semibold">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={() => setOpen(!open)}
          className="h-control hover:bg-hover focus-visible:shadow-focus-inset flex w-full items-center gap-2 rounded-md px-2 text-left outline-none"
        >
          <span className="min-w-0 flex-1 truncate">{tr('Model Provider')}</span>
          {!open && (
            <span className="text-fg-secondary shrink-0 font-normal">
              {activeMeta ? activeMeta.shortName : 'Demo'}
            </span>
          )}
          <Chevron aria-hidden="true" className="size-icon-sm shrink-0" />
        </button>
      </h3>

      <div id={bodyId} className={cx('flex-col gap-1 px-1 pb-2', open ? 'flex' : 'hidden')}>
        {connectedProviders.length > 0 && (
          <div className="flex flex-wrap gap-1 px-1 pb-1">
            <button
              type="button"
              aria-pressed={activeProvider === 'demo'}
              onClick={() => setActiveProvider('demo')}
              className={cx(
                'text-caption h-6 rounded-xs border px-2 outline-none',
                activeProvider === 'demo'
                  ? 'border-line-active bg-accent-fill text-fg font-medium'
                  : 'border-line bg-elevated text-fg-secondary hover:text-fg',
              )}
            >
              Demo
            </button>
            {connectedProviders.map((p) => (
              <button
                key={p.id}
                type="button"
                aria-pressed={activeProvider === p.id}
                onClick={() => setActiveProvider(p.id)}
                className={cx(
                  'text-caption h-6 rounded-xs border px-2 outline-none',
                  activeProvider === p.id
                    ? 'border-line-active bg-accent-fill text-fg font-medium'
                    : 'border-line bg-elevated text-fg-secondary hover:text-fg',
                )}
              >
                {p.shortName}
              </button>
            ))}
          </div>
        )}

        {activeMeta ? (
          <div className="border-line-active bg-accent-fill flex flex-col gap-1.5 rounded-sm border p-2">
            <p className="text-label flex items-center gap-2">
              <Bot aria-hidden="true" className="size-icon-sm shrink-0" />
              <span className="font-semibold">{activeMeta.shortName}</span>
              <span className="text-fg-secondary min-w-0 truncate">{activeMeta.name}</span>
              <span className="text-success ml-auto shrink-0">{tr('Active')}</span>
            </p>
            {activeModels.length > 0 ? (
              <select
                aria-label={tr('AI model')}
                value={selectedLiveModel ?? ''}
                onChange={(event) => setSelectedLiveModel(event.target.value)}
                className="h-control border-line-control bg-input text-label text-fg w-full rounded-sm border px-2 outline-none"
              >
                {activeModels.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                aria-label={tr('AI model')}
                value={selectedLiveModel ?? activeMeta.defaultModel}
                onChange={(event) => setSelectedLiveModel(event.target.value)}
                placeholder={tr('Model ID (configure in Settings → AI & Models)')}
                className="h-control border-line-control bg-input text-label text-fg placeholder:text-fg-muted w-full rounded-sm border px-2 outline-none"
              />
            )}
          </div>
        ) : (
          <div className="border-line-active bg-accent-fill flex flex-col gap-1.5 rounded-sm border p-2">
            <p className="text-label flex items-center gap-2">
              <FlaskConical aria-hidden="true" className="size-icon-sm shrink-0" />
              <span className="font-semibold">Demo</span>
              <span className="text-fg-secondary min-w-0 truncate">{providerLabel}</span>
              <span className="text-fg-secondary ml-auto shrink-0">{tr('Active')}</span>
            </p>
            <ModelSelect className="w-full" />
          </div>
        )}

        <ul aria-label={tr('Other providers')} className="flex flex-col">
          {UNCONNECTED_FALLBACK.map(({ name, icon: Icon }) => (
            <li
              key={name}
              className="text-label text-fg-secondary flex min-h-6 cursor-default items-center gap-2 px-2"
            >
              <Icon aria-hidden="true" className="size-icon-sm shrink-0" />
              <span className="min-w-0 flex-1 truncate">{name}</span>
              <span className="shrink-0">{tr('Not connected')}</span>
            </li>
          ))}
        </ul>
        <p className="text-caption text-fg-secondary px-2">
          {tr('Configure real API keys or local servers in File → Preferences → AI & Models.')}
        </p>
      </div>
    </section>
  )
}
