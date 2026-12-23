import type { AiCliInfo, AiCliStartMode, AiDiscoveredModel, AiProviderId } from '@shared/ai'
import {
  ArrowUp,
  Check,
  CheckCircle2,
  Download,
  KeyRound,
  MoreHorizontal,
  Plug,
  RefreshCw,
  Search,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Square,
  Terminal,
  Unplug,
  X,
  XCircle,
} from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import logoSmall from '../../assets/brand/logo-small.svg'
import { cx } from '../../components/ui/cx'
import { IconButton } from '../../components/ui/IconButton'
import { Tooltip } from '../../components/ui/Tooltip'
import { useT, type TranslationKey } from '../../i18n'
import { tr } from '../../i18n/tr'
import { planeto } from '../../services/planeto'
import { useAiProvidersStore } from '../../state/aiProvidersStore'
import { useAiStore } from '../../state/aiStore'
import { AiCliWindow, disposeCliTerminal, subscribeCliExit, type ActiveCliTab } from './AiCliWindow'
import { ProviderIcon } from './ProviderIcon'
import { WorkModeSelector } from './WorkModeSelector'

export type ProviderFilterId = 'all' | 'coding' | 'cloud' | 'local'

export interface AiModelEntry {
  readonly id: string
  readonly providerId: AiProviderId
  readonly name: string
  readonly subtitle: string
  readonly defaultModel: string
  readonly filters: readonly ProviderFilterId[]
}

const EMPTY_MODELS: readonly AiDiscoveredModel[] = []

/** Real AI providers shown in the single-column list, with official default model IDs. */
export const AI_MODEL_CATALOG: readonly AiModelEntry[] = [
  {
    id: 'claude-sonnet-4-5-20250929',
    providerId: 'anthropic',
    name: 'Claude',
    subtitle: 'Anthropic',
    defaultModel: 'claude-sonnet-4-5-20250929',
    filters: ['all', 'coding', 'cloud'],
  },
  {
    id: 'gpt-4.1',
    providerId: 'openai',
    name: 'Codex',
    subtitle: 'OpenAI',
    defaultModel: 'gpt-4.1',
    filters: ['all', 'coding', 'cloud'],
  },
  {
    id: 'gemini-2.5-pro',
    providerId: 'gemini',
    name: 'Gemini',
    subtitle: 'Google',
    defaultModel: 'gemini-2.5-pro',
    filters: ['all', 'coding', 'cloud'],
  },
  {
    id: 'deepseek-chat',
    providerId: 'deepseek',
    name: 'DeepSeek',
    subtitle: 'DeepSeek API',
    defaultModel: 'deepseek-chat',
    filters: ['all', 'coding', 'cloud'],
  },
  {
    id: 'qwen2.5-coder:32b',
    providerId: 'ollama',
    name: 'Ollama',
    subtitle: 'Local models',
    defaultModel: 'qwen2.5-coder:32b',
    filters: ['all', 'coding', 'local'],
  },
  {
    id: 'codestral-latest',
    providerId: 'mistral',
    name: 'Mistral AI',
    subtitle: 'Codestral',
    defaultModel: 'codestral-latest',
    filters: ['all', 'coding', 'cloud'],
  },
  {
    id: 'openrouter/auto',
    providerId: 'openrouter',
    name: 'OpenRouter',
    subtitle: 'Many models',
    defaultModel: 'anthropic/claude-sonnet-4.5',
    filters: ['all', 'cloud'],
  },
  {
    id: 'grok-3',
    providerId: 'xai',
    name: 'Grok',
    subtitle: 'xAI',
    defaultModel: 'grok-3',
    filters: ['all', 'cloud'],
  },
]

const FILTERS: readonly { readonly id: ProviderFilterId; readonly labelKey: TranslationKey }[] = [
  { id: 'all', labelKey: 'ai.filterAll' },
  { id: 'coding', labelKey: 'ai.filterCoding' },
  { id: 'cloud', labelKey: 'ai.filterCloud' },
  { id: 'local', labelKey: 'ai.filterLocal' },
]

export interface AiModelsPanelProps {
  readonly onOpenSettings?: () => void
  readonly onClose?: () => void
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable
}

export function AiModelsPanel({ onOpenSettings, onClose }: AiModelsPanelProps) {
  const t = useT()
  const providers = useAiProvidersStore((state) => state.providers)
  const loadProviders = useAiProvidersStore((state) => state.loadProviders)
  const activeProvider = useAiProvidersStore((state) => state.activeProvider)
  const setActiveProvider = useAiProvidersStore((state) => state.setActiveProvider)
  const setSelectedLiveModel = useAiProvidersStore((state) => state.setSelectedLiveModel)
  const saveProvider = useAiProvidersStore((state) => state.saveProvider)
  const clearKey = useAiProvidersStore((state) => state.clearKey)
  const testConnection = useAiProvidersStore((state) => state.testConnection)
  const fetchModels = useAiProvidersStore((state) => state.fetchModels)
  const testResults = useAiProvidersStore((state) => state.testResults)
  const modelsByProvider = useAiProvidersStore((state) => state.modelsByProvider)

  // Lemonade AI component edit state from aiStore
  const attachedChips = useAiStore((state) => state.attachedChips)
  const removeChip = useAiStore((state) => state.removeChip)
  const draft = useAiStore((state) => state.draft)
  const setDraft = useAiStore((state) => state.setDraft)
  const running = useAiStore((state) => state.running)
  const reply = useAiStore((state) => state.reply)
  const send = useAiStore((state) => state.send)
  const stop = useAiStore((state) => state.stop)
  const focusRequest = useAiStore((state) => state.focusRequest)
  const errorMessage = useAiStore((state) => state.errorMessage)

  const [filter, setFilter] = useState<ProviderFilterId>('all')
  const [query, setQuery] = useState('')
  const [connectId, setConnectId] = useState<AiProviderId | null>(null)
  const [menuId, setMenuId] = useState<AiProviderId | null>(null)
  const [apiKeyInput, setApiKeyInput] = useState('')
  const [urlInput, setUrlInput] = useState('')
  const [modelInput, setModelInput] = useState('')
  const [busy, setBusy] = useState(false)
  // Keeps the composer while it has focus, so emptying the text does not remove it mid-typing.
  const [editing, setEditing] = useState(false)

  // Real CLI detection & embedded interactive CLI sessions
  const [cliInfos, setCliInfos] = useState<readonly AiCliInfo[]>([])
  const [cliSessions, setCliSessions] = useState<readonly ActiveCliTab[]>([])
  const [openCliSessionId, setOpenCliSessionId] = useState<string | null>(null)
  const [launchingCliId, setLaunchingCliId] = useState<AiProviderId | null>(null)
  const [cliError, setCliError] = useState<string | null>(null)

  const sectionRef = useRef<HTMLElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const editInputRef = useRef<HTMLTextAreaElement>(null)
  const tabListRef = useRef<HTMLDivElement>(null)
  const tabRefs = useRef<Partial<Record<ProviderFilterId, HTMLButtonElement | null>>>({})
  const [indicator, setIndicator] = useState<{ left: number; width: number }>({
    left: 0,
    width: 0,
  })

  useEffect(() => {
    void loadProviders()
    void planeto.ai?.listClis().then((res) => {
      if (res.ok) setCliInfos(res.value)
    })
  }, [loadProviders])

  useEffect(
    () =>
      subscribeCliExit((sessionId, exitCode) => {
        setCliSessions((prev) =>
          prev.map((s) => (s.sessionId === sessionId ? { ...s, exited: true, exitCode } : s)),
        )
      }),
    [],
  )

  useEffect(() => {
    if (focusRequest > 0) {
      requestAnimationFrame(() => {
        setOpenCliSessionId(null)
        requestAnimationFrame(() => editInputRef.current?.focus())
      })
    }
  }, [focusRequest])

  // "/" shortcut activates provider search when focus is inside the right sidebar and not editing text
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (openCliSessionId !== null) return
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return
      if (isEditableElement(event.target)) return
      const sidebar = document.getElementById('right-sidebar')
      if (!sidebar || !sidebar.contains(document.activeElement)) return
      event.preventDefault()
      searchInputRef.current?.focus()
      searchInputRef.current?.select()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [openCliSessionId])

  // Close the three-dots context menu on outside click or Escape
  useEffect(() => {
    if (!menuId) return
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null
      if (!target?.closest('[data-provider-menu]')) setMenuId(null)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuId(null)
    }
    window.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [menuId])

  // Measure active filter tab for the animated purple underline
  useLayoutEffect(() => {
    if (openCliSessionId !== null) return
    const update = () => {
      const btn = tabRefs.current[filter]
      const list = tabListRef.current
      if (!btn || !list) return
      setIndicator({ left: btn.offsetLeft, width: btn.offsetWidth })
    }
    update()
    const list = tabListRef.current
    const btn = tabRefs.current[filter]
    if (!list || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(update)
    observer.observe(list)
    if (btn) observer.observe(btn)
    return () => observer.disconnect()
  }, [filter, t, openCliSessionId])

  const statusMap = useMemo(() => new Map(providers.map((p) => [p.id, p])), [providers])
  const cliMap = useMemo(() => new Map(cliInfos.map((c) => [c.providerId, c])), [cliInfos])
  const activeSessionByProvider = useMemo(() => {
    const map = new Map<AiProviderId, ActiveCliTab>()
    for (const session of cliSessions) {
      if (!session.exited) map.set(session.providerId, session)
    }
    return map
  }, [cliSessions])

  const { connectedList, availableList } = useMemo(() => {
    const q = query.trim().toLowerCase()
    const matching = AI_MODEL_CATALOG.filter((entry) => {
      if (filter !== 'all' && !entry.filters.includes(filter)) return false
      if (!q) return true
      return (
        entry.name.toLowerCase().includes(q) ||
        tr(entry.subtitle).toLowerCase().includes(q) ||
        entry.defaultModel.toLowerCase().includes(q)
      )
    })
    const connected: AiModelEntry[] = []
    const available: AiModelEntry[] = []
    for (const entry of matching) {
      const hasLiveCli = activeSessionByProvider.has(entry.providerId)
      const apiConnected = statusMap.get(entry.providerId)?.connected === true
      if (hasLiveCli || apiConnected) connected.push(entry)
      else available.push(entry)
    }
    return { connectedList: connected, availableList: available }
  }, [filter, query, statusMap, activeSessionByProvider])

  const launchCli = async (providerId: AiProviderId, mode: AiCliStartMode = 'run') => {
    setMenuId(null)
    setCliError(null)
    const existing = activeSessionByProvider.get(providerId)
    if (existing && mode === 'run') {
      setOpenCliSessionId(existing.sessionId)
      return
    }
    if (!planeto.ai) return
    setLaunchingCliId(providerId)
    const res = await planeto.ai.startCli(providerId, 80, 24, mode)
    setLaunchingCliId(null)
    if (res.ok) {
      const tab: ActiveCliTab = { ...res.value, exited: false }
      setCliSessions((prev) => [...prev.filter((s) => s.providerId !== providerId), tab])
      setOpenCliSessionId(tab.sessionId)
      setActiveProvider(providerId)
    } else {
      setCliError(res.error.message)
    }
  }

  const closeCliSession = async (sessionId: string) => {
    await planeto.ai?.closeCli(sessionId)
    disposeCliTerminal(sessionId)
    setCliSessions((prev) => {
      const remaining = prev.filter((s) => s.sessionId !== sessionId)
      if (openCliSessionId === sessionId) {
        setOpenCliSessionId(remaining[0]?.sessionId ?? null)
      }
      return remaining
    })
  }

  const restartCliSession = async (providerId: AiProviderId, oldSessionId: string) => {
    await planeto.ai?.closeCli(oldSessionId)
    disposeCliTerminal(oldSessionId)
    setCliSessions((prev) => prev.filter((s) => s.sessionId !== oldSessionId))
    await launchCli(providerId, 'run')
  }

  const openApiConnect = (entry: AiModelEntry) => {
    const current = statusMap.get(entry.providerId)
    setMenuId(null)
    setConnectId(entry.providerId)
    setApiKeyInput('')
    setUrlInput(current?.baseUrl ?? '')
    setModelInput(current?.defaultModel || entry.defaultModel)
    if (current?.connected) void fetchModels(entry.providerId)
  }

  const submitConnect = async () => {
    if (!connectId) return
    setBusy(true)
    await saveProvider(connectId, {
      ...(apiKeyInput.trim() ? { apiKey: apiKeyInput.trim() } : {}),
      ...(urlInput.trim() ? { baseUrl: urlInput.trim() } : {}),
      ...(modelInput.trim() ? { defaultModel: modelInput.trim() } : {}),
    })
    await testConnection(connectId)
    setActiveProvider(connectId)
    if (modelInput.trim()) setSelectedLiveModel(modelInput.trim())
    setApiKeyInput('')
    setBusy(false)
  }

  const handleDisconnect = async (id: AiProviderId) => {
    setMenuId(null)
    const liveSession = activeSessionByProvider.get(id)
    if (liveSession) await closeCliSession(liveSession.sessionId)
    await clearKey(id)
    if (activeProvider === id) setActiveProvider('demo')
    if (connectId === id) setConnectId(null)
  }

  const connectMeta = connectId ? statusMap.get(connectId) : undefined
  const connectTest = connectId ? testResults[connectId] : undefined
  const connectModels = connectId ? (modelsByProvider[connectId] ?? EMPTY_MODELS) : EMPTY_MODELS

  // When a live AI CLI window (Claude Code / Codex / Gemini CLI / Ollama / OpenCode) is open
  if (openCliSessionId && cliSessions.length > 0) {
    return (
      <section
        ref={sectionRef}
        aria-label={t('ai.providersTitle')}
        className="flex h-full min-h-0 flex-col bg-[var(--bg-rightbar)] outline-none"
      >
        <AiCliWindow
          sessions={cliSessions}
          activeSessionId={openCliSessionId}
          onSelectSession={setOpenCliSessionId}
          onBack={() => setOpenCliSessionId(null)}
          onRestart={(providerId, sessionId) => void restartCliSession(providerId, sessionId)}
          onCloseSession={(sessionId) => void closeCliSession(sessionId)}
        />
      </section>
    )
  }

  return (
    <section
      ref={sectionRef}
      tabIndex={-1}
      aria-label={t('ai.providersTitle')}
      className="flex h-full min-h-0 flex-col bg-[var(--bg-rightbar)] outline-none"
    >
      {/* Header: PlanetoIDE logo + "Dostawcy AI" + subtle orbital arc + Settings & Close */}
      <header className="relative flex h-14 shrink-0 items-center justify-between overflow-hidden px-4">
        <svg
          aria-hidden="true"
          viewBox="0 0 240 56"
          className="pointer-events-none absolute inset-y-0 right-12 h-full w-60 opacity-55"
          fill="none"
        >
          <path
            d="M24 54 C 78 16, 154 14, 212 48"
            stroke="url(#planeto-orbit-stroke)"
            strokeWidth="1"
          />
          <defs>
            <linearGradient id="planeto-orbit-stroke" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#BC93FF" stopOpacity="0" />
              <stop offset="50%" stopColor="#BC93FF" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#BC93FF" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d="M148 11l.9 2.4 2.4.9-2.4.9-.9 2.4-.9-2.4-2.4-.9 2.4-.9.9-2.4Z" fill="#BC93FF" />
          <path
            d="M174 17l.6 1.6 1.6.6-1.6.6-.6 1.6-.6-1.6-1.6-.6 1.6-.6.6-1.6Z"
            fill="#E4D2FF"
            opacity="0.75"
          />
          <circle cx="160" cy="24" r="1" fill="#BC93FF" opacity="0.6" />
        </svg>

        <div className="relative z-10 flex min-w-0 items-center gap-2.5">
          <img
            src={logoSmall}
            alt=""
            aria-hidden="true"
            className="size-6 shrink-0 select-none"
            draggable={false}
          />
          <h2 className="truncate text-[16px] leading-5 font-semibold tracking-tight text-[#F4F4F6]">
            {t('ai.providersTitle')}
          </h2>
        </div>

        <div className="relative z-10 flex shrink-0 items-center gap-1">
          {onOpenSettings && (
            <IconButton
              label={t('ai.openSettings')}
              tooltip={t('ai.openSettings')}
              icon={Settings}
              onClick={onOpenSettings}
              className="size-8 rounded-[8px] text-[#999BA8] transition-colors duration-150 hover:bg-[#1A1B21] hover:text-[#F4F4F6]"
            />
          )}
          {onClose && (
            <IconButton
              label={t('ai.closePanel')}
              tooltip={t('ai.closePanel')}
              icon={X}
              onClick={onClose}
              className="size-8 rounded-[8px] text-[#999BA8] transition-colors duration-150 hover:bg-[#1A1B21] hover:text-[#F4F4F6]"
            />
          )}
        </div>
      </header>

      {/* Fixed Search Bar + Horizontal Filter Tabs */}
      <div className="flex shrink-0 flex-col gap-3 px-4 pt-1">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[12px] font-medium text-[#999BA8]">{tr('Mode')}</span>
          <WorkModeSelector />
        </div>
        {(attachedChips.length > 0 || draft !== '' || reply !== '' || running || editing) && (
          <div className="flex flex-col gap-2 rounded-[10px] border border-[#BC93FF]/40 bg-[#1A1B21] p-3">
            <div className="flex items-center justify-between gap-1">
              <span className="flex items-center gap-1.5 text-[12px] font-semibold text-[#F4F4F6]">
                <Sparkles aria-hidden="true" className="size-3.5 text-[#BC93FF]" />
                {attachedChips.length > 0 ? t('ai.editComponentTitle') : tr('Prompt')}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {attachedChips.map((chip) => (
                <span
                  key={chip.id}
                  title={chip.detail}
                  className="inline-flex max-w-full items-center gap-1 rounded-[6px] border border-[#BC93FF]/30 bg-[#BC93FF]/12 px-2 py-0.5 text-[11px] font-medium text-[#F4F4F6]"
                >
                  <span className="truncate">{chip.label}</span>
                  <button
                    type="button"
                    aria-label={tr('Remove {0}', chip.label)}
                    onClick={() => removeChip(chip.id)}
                    className="shrink-0 text-[#999BA8] transition-colors hover:text-[#F4F4F6]"
                  >
                    <X aria-hidden="true" className="size-3" />
                  </button>
                </span>
              ))}
            </div>
            <textarea
              ref={editInputRef}
              rows={2}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onFocus={() => setEditing(true)}
              onBlur={() => setEditing(false)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
                  event.preventDefault()
                  void send(draft)
                }
              }}
              placeholder={t('ai.editPlaceholder')}
              aria-label={attachedChips.length > 0 ? t('ai.editComponentTitle') : tr('Prompt')}
              className="resize-none rounded-[8px] border border-[rgba(255,255,255,0.08)] bg-[#111216] p-2 text-[12px] text-[#F4F4F6] placeholder:text-[#999BA8] outline-none focus:border-[#BC93FF]/60"
            />
            <div className="flex items-center justify-end gap-1.5">
              {cliSessions.some((s) => !s.exited) && draft.trim() && (
                <button
                  type="button"
                  onClick={() => {
                    const live = cliSessions.find((s) => !s.exited)
                    if (!live) return
                    const contextStr = attachedChips.map((c) => c.label).join(', ')
                    void planeto.ai?.writeCli(live.sessionId, `[${contextStr}] ${draft.trim()}\r`)
                    setDraft('')
                    setOpenCliSessionId(live.sessionId)
                  }}
                  className="inline-flex h-7 items-center gap-1 rounded-[8px] border border-[#BC93FF]/50 bg-[#BC93FF]/12 px-2.5 text-[12px] font-medium text-[#F4F4F6] hover:bg-[#BC93FF]/20"
                >
                  <Terminal aria-hidden="true" className="size-3.5 text-[#BC93FF]" />
                  CLI
                </button>
              )}
              {running ? (
                <button
                  type="button"
                  onClick={stop}
                  className="inline-flex h-7 items-center gap-1 rounded-[8px] border border-[rgba(255,255,255,0.12)] bg-[#111216] px-2.5 text-[12px] font-medium text-[#F4F4F6]"
                >
                  <Square aria-hidden="true" className="size-3" />
                  {t('ai.stopPrompt')}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!draft.trim()}
                  onClick={() => void send(draft)}
                  className="disabled:opacity-disabled inline-flex h-7 items-center gap-1 rounded-[8px] bg-[#BC93FF] px-3 text-[12px] font-semibold text-[#111216] transition-opacity hover:opacity-90"
                >
                  <ArrowUp aria-hidden="true" className="size-3.5" />
                  {t('ai.sendPrompt')}
                </button>
              )}
            </div>
            {errorMessage && (
              <p role="alert" className="text-error text-[12px]">
                {errorMessage}
              </p>
            )}
            {reply && (
              <div className="max-h-28 overflow-auto rounded-[8px] border border-[rgba(255,255,255,0.08)] bg-[#111216] p-2 text-[12px] whitespace-pre-wrap text-[#999BA8]">
                {reply}
              </div>
            )}
          </div>
        )}

        {/* Search bar with "/" keyboard badge */}
        <div className="relative flex items-center">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 size-4 text-[#999BA8]"
            strokeWidth={1.75}
          />
          <input
            ref={searchInputRef}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                if (query) setQuery('')
                else event.currentTarget.blur()
              }
            }}
            placeholder={t('ai.searchProvider')}
            aria-label={t('ai.searchProvider')}
            className="h-10 w-full rounded-[10px] border border-[rgba(255,255,255,0.08)] bg-[#1A1B21] pr-10 pl-9 text-[13px] text-[#F4F4F6] placeholder:text-[#999BA8] transition-colors duration-150 outline-none hover:border-[rgba(255,255,255,0.14)] focus:border-[#BC93FF]/60"
          />
          {query ? (
            <button
              type="button"
              aria-label={tr('Clear search')}
              onClick={() => {
                setQuery('')
                searchInputRef.current?.focus()
              }}
              className="absolute right-2.5 flex size-5 items-center justify-center rounded-[5px] text-[#999BA8] transition-colors hover:bg-[rgba(255,255,255,0.08)] hover:text-[#F4F4F6]"
            >
              <X aria-hidden="true" className="size-3.5" />
            </button>
          ) : (
            <kbd
              aria-hidden="true"
              className="pointer-events-none absolute right-2.5 flex h-5 min-w-5 items-center justify-center rounded-[5px] border border-[rgba(255,255,255,0.12)] bg-[#111216]/70 px-1.5 font-mono text-[11px] leading-none text-[#999BA8]"
            >
              /
            </kbd>
          )}
        </div>

        {/* Horizontal Filter Tabs with animated purple underline */}
        <div
          ref={tabListRef}
          role="tablist"
          aria-label={tr('Provider categories')}
          className="relative flex items-center gap-4 overflow-x-auto border-b border-[rgba(255,255,255,0.08)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {FILTERS.map((f) => {
            const active = filter === f.id
            return (
              <button
                key={f.id}
                ref={(el) => {
                  tabRefs.current[f.id] = el
                }}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(f.id)}
                className={cx(
                  'shrink-0 pb-2.5 text-[13px] whitespace-nowrap transition-colors duration-150 outline-none focus-visible:text-[#BC93FF]',
                  active
                    ? 'font-medium text-[#F4F4F6]'
                    : 'font-normal text-[#999BA8] hover:text-[#F4F4F6]',
                )}
              >
                {t(f.labelKey)}
              </button>
            )
          })}
          <span
            aria-hidden="true"
            style={{
              transform: `translateX(${indicator.left}px)`,
              width: indicator.width,
            }}
            className="pointer-events-none absolute bottom-0 left-0 h-[2px] rounded-full bg-[#BC93FF] transition-[transform,width] duration-200 ease-out"
          />
        </div>
      </div>

      {/* ONLY scrollable area: CLI error / API drawer + Connected & Available sections */}
      <div className="panel-thin-scroll min-h-0 flex-1 overflow-y-auto px-4 pt-3.5 pb-4">
        {cliError && (
          <div className="border-error/40 bg-error/10 text-error mb-3 flex items-center justify-between gap-2 rounded-[8px] border px-3 py-2 text-[12px]">
            <span className="truncate">{cliError}</span>
            <button type="button" onClick={() => setCliError(null)} aria-label={tr('Dismiss')}>
              <X aria-hidden="true" className="size-3.5" />
            </button>
          </div>
        )}

        {/* Optional API Key Connect / Configure Drawer (from ... menu) */}
        {connectId && (
          <div className="mb-4 flex flex-col gap-2 rounded-[10px] border border-[#BC93FF]/40 bg-[#1A1B21] p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <ProviderIcon providerId={connectId} size={18} />
                <span className="truncate text-[13px] font-semibold text-[#F4F4F6]">
                  {connectMeta?.name ?? connectId} · API
                </span>
              </div>
              <button
                type="button"
                aria-label={tr('Close connect panel')}
                onClick={() => setConnectId(null)}
                className="flex size-6 items-center justify-center rounded-[6px] text-[#999BA8] transition-colors hover:bg-[rgba(255,255,255,0.06)] hover:text-[#F4F4F6]"
              >
                <X aria-hidden="true" className="size-3.5" />
              </button>
            </div>

            {connectMeta?.requiresKey !== false && (
              <input
                type="password"
                value={apiKeyInput}
                onChange={(event) => setApiKeyInput(event.target.value)}
                placeholder={
                  connectMeta?.hasKey ? t('ai.keySavedPlaceholder') : t('ai.apiKeyPlaceholder')
                }
                aria-label={tr('API Key')}
                className="h-8 rounded-[8px] border border-[rgba(255,255,255,0.08)] bg-[#111216] px-2.5 text-[12px] text-[#F4F4F6] placeholder:text-[#999BA8] outline-none focus:border-[#BC93FF]/60"
              />
            )}

            {connectModels.length > 0 ? (
              <select
                value={modelInput}
                onChange={(event) => setModelInput(event.target.value)}
                aria-label={tr('Model ID')}
                className="h-8 rounded-[8px] border border-[rgba(255,255,255,0.08)] bg-[#111216] px-2.5 text-[12px] text-[#F4F4F6] outline-none focus:border-[#BC93FF]/60"
              >
                {connectModels.map((m) => (
                  <option key={m.id} value={m.id} className="bg-[#111216]">
                    {m.label}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                value={modelInput}
                onChange={(event) => setModelInput(event.target.value)}
                placeholder={tr('Model ID (e.g. {0})', 'claude-sonnet-4-5-20250929')}
                aria-label={tr('Model ID')}
                className="h-8 rounded-[8px] border border-[rgba(255,255,255,0.08)] bg-[#111216] px-2.5 text-[12px] text-[#F4F4F6] placeholder:text-[#999BA8] outline-none focus:border-[#BC93FF]/60"
              />
            )}

            <input
              type="text"
              value={urlInput}
              onChange={(event) => setUrlInput(event.target.value)}
              placeholder={tr('Base URL')}
              aria-label={tr('Base URL')}
              className="h-8 rounded-[8px] border border-[rgba(255,255,255,0.08)] bg-[#111216] px-2.5 text-[12px] text-[#F4F4F6] placeholder:text-[#999BA8] outline-none focus:border-[#BC93FF]/60"
            />

            <div className="flex items-center gap-2 pt-0.5">
              <button
                type="button"
                disabled={busy}
                onClick={() => void submitConnect()}
                className="disabled:opacity-disabled inline-flex h-8 items-center gap-1.5 rounded-[8px] bg-[#BC93FF] px-3 text-[12px] font-semibold text-[#111216] transition-opacity hover:opacity-90"
              >
                <KeyRound aria-hidden="true" className="size-3.5" />
                {busy ? t('ai.connecting') : t('ai.saveAndConnect')}
              </button>
              {connectTest && (
                <span
                  className={cx(
                    'flex min-w-0 flex-1 items-center gap-1 truncate text-[12px]',
                    connectTest.ok ? 'text-[#22C55E]' : 'text-error',
                  )}
                  title={connectTest.message}
                >
                  {connectTest.ok ? (
                    <CheckCircle2 aria-hidden="true" className="size-3.5 shrink-0" />
                  ) : (
                    <XCircle aria-hidden="true" className="size-3.5 shrink-0" />
                  )}
                  <span className="truncate">{connectTest.message}</span>
                </span>
              )}
            </div>
          </div>
        )}

        {/* Section 1: POŁĄCZONE */}
        {connectedList.length > 0 && (
          <div className="mb-5">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[12px] font-medium text-[#999BA8]">
                {t('ai.connectedSection')}
              </span>
              <span className="text-[12px] font-medium text-[#999BA8] tabular-nums">
                {connectedList.length}
              </span>
            </div>

            <div className="flex flex-col gap-2">
              {connectedList.map((entry) => {
                const isActive = activeProvider === entry.providerId
                const isMenuOpen = menuId === entry.providerId
                const meta = statusMap.get(entry.providerId)
                const cli = cliMap.get(entry.providerId)
                const liveSession = activeSessionByProvider.get(entry.providerId)
                return (
                  <div
                    key={entry.providerId}
                    data-provider-row={entry.providerId}
                    className={cx(
                      'relative flex min-h-[60px] items-center gap-3 rounded-[10px] border px-3.5 py-2.5 transition-colors duration-150',
                      isActive || connectedList.length === 1
                        ? 'border-[#BC93FF]/45 bg-[#BC93FF]/[0.07]'
                        : 'border-[rgba(255,255,255,0.08)] bg-[#1A1B21]/60 hover:border-[#BC93FF]/35 hover:bg-[#1A1B21]',
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (cli?.installed) void launchCli(entry.providerId, 'run')
                        else setActiveProvider(entry.providerId)
                      }}
                      className="flex min-w-0 flex-1 items-center gap-3 text-left outline-none"
                    >
                      <ProviderIcon providerId={entry.providerId} size={26} />
                      <span
                        aria-hidden="true"
                        className="h-6 w-px shrink-0 bg-[rgba(255,255,255,0.08)]"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[14px] leading-5 font-semibold text-[#F4F4F6]">
                          {entry.name}
                        </p>
                        <p className="truncate text-[12px] leading-4 text-[#999BA8]">
                          {liveSession ? liveSession.label : tr(entry.subtitle)}
                        </p>
                      </div>
                    </button>

                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (cli?.installed) void launchCli(entry.providerId, 'run')
                        }}
                        className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#22C55E] transition-opacity hover:opacity-85"
                      >
                        <span aria-hidden="true" className="size-2 rounded-full bg-[#22C55E]" />
                        {liveSession ? t('ai.activeCliSession') : t('ai.connected')}
                      </button>

                      <div className="relative" data-provider-menu>
                        <Tooltip text={t('ai.providerActions')} side="top">
                          <button
                            type="button"
                            aria-label={`${t('ai.providerActions')}: ${entry.name}`}
                            aria-expanded={isMenuOpen}
                            aria-haspopup="menu"
                            onClick={() =>
                              setMenuId((prev) =>
                                prev === entry.providerId ? null : entry.providerId,
                              )
                            }
                            className="flex size-7 items-center justify-center rounded-[7px] text-[#999BA8] transition-colors duration-150 hover:bg-[rgba(255,255,255,0.08)] hover:text-[#F4F4F6]"
                          >
                            <MoreHorizontal aria-hidden="true" className="size-4" />
                          </button>
                        </Tooltip>

                        {isMenuOpen && (
                          <div
                            role="menu"
                            className="shadow-popover absolute top-full right-0 z-40 mt-1 w-56 rounded-[10px] border border-[rgba(255,255,255,0.1)] bg-[#1A1B21] p-1"
                          >
                            {cli && (
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() =>
                                  void launchCli(
                                    entry.providerId,
                                    cli.installed ? 'run' : 'install',
                                  )
                                }
                                className="flex w-full items-center gap-2 rounded-[7px] px-2.5 py-1.5 text-left text-[12px] text-[#F4F4F6] transition-colors hover:bg-[rgba(255,255,255,0.06)]"
                              >
                                <Terminal aria-hidden="true" className="size-3.5 text-[#BC93FF]" />
                                {cli.installed ? t('ai.openCli') : t('ai.installCli')}
                              </button>
                            )}
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setActiveProvider(entry.providerId)
                                setMenuId(null)
                              }}
                              className="flex w-full items-center gap-2 rounded-[7px] px-2.5 py-1.5 text-left text-[12px] text-[#F4F4F6] transition-colors hover:bg-[rgba(255,255,255,0.06)]"
                            >
                              <Check
                                aria-hidden="true"
                                className={cx(
                                  'size-3.5',
                                  isActive ? 'text-[#BC93FF]' : 'text-transparent',
                                )}
                              />
                              {isActive ? t('ai.activeProvider') : t('ai.setActive')}
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => openApiConnect(entry)}
                              className="flex w-full items-center gap-2 rounded-[7px] px-2.5 py-1.5 text-left text-[12px] text-[#F4F4F6] transition-colors hover:bg-[rgba(255,255,255,0.06)]"
                            >
                              <SlidersHorizontal
                                aria-hidden="true"
                                className="size-3.5 text-[#999BA8]"
                              />
                              {t('ai.configureApiKey')}
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setMenuId(null)
                                void testConnection(entry.providerId)
                              }}
                              className="flex w-full items-center gap-2 rounded-[7px] px-2.5 py-1.5 text-left text-[12px] text-[#F4F4F6] transition-colors hover:bg-[rgba(255,255,255,0.06)]"
                            >
                              <RefreshCw aria-hidden="true" className="size-3.5 text-[#999BA8]" />
                              {t('ai.testConnection')}
                            </button>
                            {meta?.hasKey || isActive || liveSession ? (
                              <>
                                <div className="my-1 h-px bg-[rgba(255,255,255,0.08)]" />
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => void handleDisconnect(entry.providerId)}
                                  className="text-error flex w-full items-center gap-2 rounded-[7px] px-2.5 py-1.5 text-left text-[12px] transition-colors hover:bg-[rgba(255,255,255,0.06)]"
                                >
                                  <Unplug aria-hidden="true" className="size-3.5" />
                                  {t('ai.disconnect')}
                                </button>
                              </>
                            ) : null}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {/* Section 2: DOSTĘPNE */}
        {availableList.length > 0 && (
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-[12px] font-medium text-[#999BA8]">
                {t('ai.availableSection')}
              </span>
              <span className="text-[12px] font-medium text-[#999BA8] tabular-nums">
                {availableList.length}
              </span>
            </div>

            <div className="divide-y divide-[rgba(255,255,255,0.06)]">
              {availableList.map((entry) => {
                const cli = cliMap.get(entry.providerId)
                const isLaunching = launchingCliId === entry.providerId
                const cliInstalled = cli?.installed === true
                return (
                  <div
                    key={entry.providerId}
                    data-provider-row={entry.providerId}
                    className="group flex min-h-[60px] items-center gap-3 rounded-[8px] px-2 py-2.5 transition-colors duration-150 hover:bg-[#1A1B21]/75"
                  >
                    <ProviderIcon providerId={entry.providerId} size={26} />
                    <span
                      aria-hidden="true"
                      className="h-6 w-px shrink-0 bg-[rgba(255,255,255,0.08)]"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[14px] leading-5 font-semibold text-[#F4F4F6]">
                        {entry.name}
                      </p>
                      <p className="truncate text-[12px] leading-4 text-[#999BA8]">
                        {cliInstalled
                          ? `${tr(entry.subtitle)} · ${cli.command}`
                          : tr(entry.subtitle)}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        disabled={isLaunching}
                        onClick={() => {
                          if (cli)
                            void launchCli(entry.providerId, cliInstalled ? 'run' : 'install')
                          else openApiConnect(entry)
                        }}
                        className="disabled:opacity-disabled inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[8px] border border-[rgba(255,255,255,0.12)] bg-[#1A1B21] px-3 text-[12px] font-medium text-[#F4F4F6] transition-all duration-150 hover:border-[#BC93FF]/50 hover:bg-[#22232B] active:scale-[0.98]"
                      >
                        {cliInstalled ? (
                          <Terminal
                            aria-hidden="true"
                            className="size-3.5 text-[#BC93FF] group-hover:text-[#D8B4FE]"
                          />
                        ) : cli ? (
                          <Download aria-hidden="true" className="size-3.5 text-[#999BA8]" />
                        ) : (
                          <Plug
                            aria-hidden="true"
                            className="size-3.5 text-[#999BA8] group-hover:text-[#F4F4F6]"
                          />
                        )}
                        <span>
                          {cliInstalled
                            ? t('ai.openCli')
                            : cli
                              ? t('ai.installCli')
                              : t('ai.connect')}
                        </span>
                      </button>

                      <Tooltip text={t('ai.configureApiKey')} side="top">
                        <button
                          type="button"
                          aria-label={`${t('ai.configureApiKey')}: ${entry.name}`}
                          onClick={() => openApiConnect(entry)}
                          className="flex size-8 items-center justify-center rounded-[8px] text-[#999BA8] opacity-0 transition-all duration-150 group-hover:opacity-100 hover:bg-[rgba(255,255,255,0.08)] hover:text-[#F4F4F6] focus-visible:opacity-100"
                        >
                          <KeyRound aria-hidden="true" className="size-3.5" />
                        </button>
                      </Tooltip>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {connectedList.length === 0 && availableList.length === 0 && (
          <div className="flex flex-col items-center justify-center py-10 text-center">
            <p className="text-[13px] text-[#999BA8]">{t('ai.noMatches')}</p>
          </div>
        )}
      </div>
    </section>
  )
}
