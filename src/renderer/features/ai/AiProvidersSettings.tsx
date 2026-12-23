import type { AiDiscoveredModel, AiProviderId, AiProviderStatus } from '@shared/ai'
import { changesServer } from '@shared/ai-url'
import { CheckCircle2, KeyRound, RefreshCw, Trash2, XCircle } from 'lucide-react'
import { useEffect, useState } from 'react'
import { cx } from '../../components/ui/cx'
import { useAiProvidersStore } from '../../state/aiProvidersStore'
import { ProviderIcon } from './ProviderIcon'
import { tr } from '../../i18n/tr'

const EMPTY_MODELS: readonly AiDiscoveredModel[] = []

function ProviderRow({ provider }: { readonly provider: AiProviderStatus }) {
  const saveProvider = useAiProvidersStore((state) => state.saveProvider)
  const clearKey = useAiProvidersStore((state) => state.clearKey)
  const testConnection = useAiProvidersStore((state) => state.testConnection)
  const fetchModels = useAiProvidersStore((state) => state.fetchModels)
  const testResult = useAiProvidersStore((state) => state.testResults[provider.id])
  const models = useAiProvidersStore((state) => state.modelsByProvider[provider.id] ?? EMPTY_MODELS)

  const [apiKey, setApiKey] = useState('')
  const [baseUrl, setBaseUrl] = useState(provider.baseUrl)
  const [defaultModel, setDefaultModel] = useState(provider.defaultModel)
  const [busy, setBusy] = useState(false)

  const save = async () => {
    setBusy(true)
    await saveProvider(provider.id, {
      ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}),
      baseUrl,
      defaultModel,
    })
    setApiKey('')
    setBusy(false)
  }

  return (
    <div className="border-line bg-card flex flex-col gap-2 rounded-md border p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <ProviderIcon providerId={provider.id} />
          <div className="min-w-0">
            <p className="text-body text-fg font-semibold">{provider.name}</p>
            <p className="text-caption text-fg-secondary">
              {provider.kind === 'local' ? tr('Local server') : tr('Cloud API')}
              {provider.hasKey ? tr(' · Key saved in safeStorage') : ''}
            </p>
          </div>
        </div>
        <span
          className={cx(
            'text-caption rounded-xs px-2 py-0.5 font-medium',
            provider.connected ? 'bg-accent-fill text-success' : 'bg-elevated text-fg-secondary',
          )}
        >
          {provider.connected ? tr('Configured') : tr('Not connected')}
        </span>
      </div>

      {provider.note && <p className="text-caption text-warning">{provider.note}</p>}

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {provider.requiresKey && provider.id !== 'copilot' && (
          <label className="flex flex-col gap-1">
            <span className="text-caption text-fg-secondary">{tr('API Key')}</span>
            <div className="flex gap-1">
              <input
                type="password"
                value={apiKey}
                onChange={(event) => setApiKey(event.target.value)}
                placeholder={provider.hasKey ? tr('•••••••• (saved)') : tr('Enter API key')}
                aria-label={tr('{0} API key', provider.name)}
                className="h-control border-line-control bg-input text-label text-fg placeholder:text-fg-muted min-w-0 flex-1 rounded-sm border px-2 outline-none"
              />
              {provider.hasKey && (
                <button
                  type="button"
                  title={tr('Clear saved API key')}
                  aria-label={tr('Clear {0} API key', provider.name)}
                  onClick={() => void clearKey(provider.id)}
                  className="h-control border-line text-fg-secondary hover:text-error rounded-sm border px-2"
                >
                  <Trash2 aria-hidden="true" className="size-icon-sm" />
                </button>
              )}
            </div>
          </label>
        )}

        <label className="flex flex-col gap-1">
          <span className="text-caption text-fg-secondary">{tr('Base URL')}</span>
          <input
            type="text"
            value={baseUrl}
            onChange={(event) => setBaseUrl(event.target.value)}
            aria-label={tr('{0} Base URL', provider.name)}
            className="h-control border-line-control bg-input text-label text-fg rounded-sm border px-2 outline-none"
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-caption text-fg-secondary">{tr('Default Model')}</span>
          {models.length > 0 ? (
            <select
              value={defaultModel}
              onChange={(event) => setDefaultModel(event.target.value)}
              aria-label={tr('{0} Default Model', provider.name)}
              className="h-control border-line-control bg-input text-label text-fg rounded-sm border px-2 outline-none"
            >
              <option value="">{tr('Select discovered model...')}</option>
              {models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          ) : (
            <input
              type="text"
              value={defaultModel}
              onChange={(event) => setDefaultModel(event.target.value)}
              placeholder={tr('e.g. {0}', 'claude-sonnet-4-5 / gpt-4o / llama3')}
              aria-label={tr('{0} Default Model', provider.name)}
              className="h-control border-line-control bg-input text-label text-fg placeholder:text-fg-muted rounded-sm border px-2 outline-none"
            />
          )}
        </label>
      </div>

      {provider.hasKey && changesServer(provider.baseUrl, baseUrl) && (
        <p role="status" className="text-caption text-warning">
          {tr('Saving another server address removes the saved key. Enter the key again.')}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button
          type="button"
          disabled={busy || provider.id === 'copilot'}
          onClick={() => void save()}
          className="h-control bg-accent-purple text-on-accent disabled:opacity-disabled flex items-center gap-1 rounded-sm px-2.5 text-xs font-semibold"
        >
          <KeyRound aria-hidden="true" className="size-3.5" />
          {tr('Save')}
        </button>
        <button
          type="button"
          disabled={provider.id === 'copilot'}
          onClick={() => void testConnection(provider.id)}
          className="h-control border-line-control bg-elevated text-label text-fg hover:bg-hover disabled:opacity-disabled rounded-sm border px-2.5"
        >
          {tr('Test Connection')}
        </button>
        <button
          type="button"
          disabled={provider.id === 'copilot'}
          onClick={() => void fetchModels(provider.id)}
          className="h-control border-line text-label text-fg-secondary hover:bg-hover hover:text-fg disabled:opacity-disabled flex items-center gap-1 rounded-sm border px-2"
        >
          <RefreshCw aria-hidden="true" className="size-3.5" />
          {tr('Refresh Models')}
        </button>
        {testResult && (
          <span
            className={cx(
              'text-caption flex items-center gap-1',
              testResult.ok ? 'text-success' : 'text-error',
            )}
          >
            {testResult.ok ? (
              <CheckCircle2 aria-hidden="true" className="size-3.5 shrink-0" />
            ) : (
              <XCircle aria-hidden="true" className="size-3.5 shrink-0" />
            )}
            {testResult.message}
          </span>
        )}
      </div>
    </div>
  )
}

export function AiProvidersSettings({ highlight }: { readonly highlight?: AiProviderId }) {
  const providers = useAiProvidersStore((state) => state.providers)
  const loadProviders = useAiProvidersStore((state) => state.loadProviders)

  useEffect(() => {
    void loadProviders()
  }, [loadProviders])

  const ordered = highlight
    ? [
        ...providers.filter((p) => p.id === highlight),
        ...providers.filter((p) => p.id !== highlight),
      ]
    : providers

  return (
    <div className="flex flex-col gap-3 py-2">
      <p className="text-label text-fg-secondary">
        {tr(
          'API keys are encrypted in Electron main process with system safeStorage and never leave the main process.',
        )}
      </p>
      {ordered.map((provider) => (
        <ProviderRow key={provider.id} provider={provider} />
      ))}
    </div>
  )
}
