import {
  ACCENT_COLORS,
  APP_LOCALES,
  UI_DENSITIES,
  type AccentColor,
  type AppLocale,
  type AppSettings,
  type UiDensity,
} from '@shared/types'
import {
  Blocks,
  Code2,
  Cpu,
  Globe,
  Info,
  Keyboard,
  LayoutGrid,
  MessageCircle,
  Music,
  Palette,
  RefreshCw,
  RotateCcw,
  Search,
  Shield,
  Terminal,
  type LucideIcon,
} from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { cx } from '../../components/ui/cx'
import { LOCALE_LABELS, useT, type TranslationKey } from '../../i18n'
import { useLayoutStore } from '../../state/layoutStore'
import { useSettingsStore } from '../../state/settingsStore'
import { tr } from '../../i18n/tr'
import { DiscordSettings } from '../discord/DiscordSettings'
import { AboutDetails } from './AboutDetails'
import { UpdatesSettings } from './UpdatesSettings'

export type SettingsCategory =
  | 'general'
  | 'appearance'
  | 'editor'
  | 'workspace'
  | 'ai'
  | 'skills'
  | 'terminal'
  | 'music'
  | 'discord'
  | 'shortcuts'
  | 'privacy'
  | 'updates'
  | 'about'

const CATEGORIES: readonly {
  readonly id: SettingsCategory
  readonly labelKey: TranslationKey
  readonly icon: LucideIcon
  readonly keywords: string
}[] = [
  {
    id: 'general',
    labelKey: 'settings.cat.general',
    icon: Globe,
    keywords: 'language english polski auto save session startup',
  },
  {
    id: 'appearance',
    labelKey: 'settings.cat.appearance',
    icon: Palette,
    keywords: 'theme accent color motion glow density',
  },
  {
    id: 'editor',
    labelKey: 'settings.cat.editor',
    icon: Code2,
    keywords: 'font size tab wrap minimap line numbers ligatures',
  },
  {
    id: 'workspace',
    labelKey: 'settings.cat.workspace',
    icon: LayoutGrid,
    keywords: 'layout panels reset map',
  },
  {
    id: 'ai',
    labelKey: 'settings.cat.ai',
    icon: Cpu,
    keywords: 'providers claude openai gemini ollama copilot api key models',
  },
  {
    id: 'skills',
    labelKey: 'settings.cat.skills',
    icon: Blocks,
    keywords: 'skills permissions install local',
  },
  {
    id: 'terminal',
    labelKey: 'settings.cat.terminal',
    icon: Terminal,
    keywords: 'shell powershell cmd profile',
  },
  {
    id: 'music',
    labelKey: 'settings.cat.music',
    icon: Music,
    keywords: 'music player volume dock spotify audio',
  },
  {
    id: 'discord',
    labelKey: 'settings.cat.discord',
    icon: MessageCircle,
    keywords: 'discord rich presence status activity privacy',
  },
  {
    id: 'shortcuts',
    labelKey: 'settings.cat.shortcuts',
    icon: Keyboard,
    keywords: 'keybindings keyboard shortcuts',
  },
  {
    id: 'privacy',
    labelKey: 'settings.cat.privacy',
    icon: Shield,
    keywords: 'security sandbox csp secrets safstorage trust',
  },
  {
    id: 'updates',
    labelKey: 'settings.cat.updates',
    icon: RefreshCw,
    keywords: 'update version channel beta stable download install history logs aktualizacje',
  },
  {
    id: 'about',
    labelKey: 'settings.cat.about',
    icon: Info,
    keywords: 'version electron node chrome license github',
  },
]

function Row({
  title,
  description,
  control,
}: {
  readonly title: string
  readonly description?: string
  readonly control: ReactNode
}) {
  return (
    <div className="border-line flex items-center justify-between gap-4 border-b py-3">
      <div className="min-w-0">
        <p className="text-body text-fg font-medium">{title}</p>
        {description && <p className="text-label text-fg-secondary mt-0.5">{description}</p>}
      </div>
      <div className="shrink-0">{control}</div>
    </div>
  )
}

function Toggle({
  checked,
  label,
  onChange,
}: {
  readonly checked: boolean
  readonly label: string
  readonly onChange: (next: boolean) => void
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cx(
        'border-line-control focus-visible:shadow-focus-inset relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border p-0.5 transition-colors outline-none',
        checked ? 'bg-accent-purple border-accent-purple' : 'bg-input',
      )}
    >
      <span
        aria-hidden="true"
        className={cx(
          'bg-fg size-3.5 rounded-full transition-transform',
          checked ? 'translate-x-4' : 'translate-x-0',
        )}
      />
    </button>
  )
}

const SELECT_CLS =
  'h-control border-line-control bg-input text-body text-fg focus-visible:shadow-focus-inset rounded-sm border px-2 outline-none'

/** Captures the language active when the app booted so reverting to it hides the restart notice. */
const BOOT_LANGUAGE: AppLocale = useSettingsStore.getState().settings.general.language

export interface SettingsPanelProps {
  readonly initialCategory?: SettingsCategory
  readonly compact?: boolean
  readonly onOpenFull?: () => void
  readonly aiProvidersSlot?: ReactNode
  readonly shortcutsList?: readonly (readonly [string, string])[]
}

export function SettingsPanel({
  initialCategory = 'general',
  compact = false,
  onOpenFull,
  aiProvidersSlot,
  shortcutsList = [],
}: SettingsPanelProps) {
  const t = useT()
  const settings = useSettingsStore((state) => state.settings)
  const setLanguage = useSettingsStore((state) => state.setLanguage)
  const updateGeneral = useSettingsStore((state) => state.updateGeneral)
  const setReducedMotion = useSettingsStore((state) => state.setReducedMotion)
  const updateAppearance = useSettingsStore((state) => state.updateAppearance)
  const updateEditor = useSettingsStore((state) => state.updateEditor)
  const updateMusic = useSettingsStore((state) => state.updateMusic)
  const resetSettings = useSettingsStore((state) => state.resetSettings)
  const resetLayout = useLayoutStore((state) => state.resetLayout)

  const [category, setCategory] = useState<SettingsCategory>(initialCategory)
  const [query, setQuery] = useState('')
  const languageChanged = settings.general.language !== BOOT_LANGUAGE

  const changeLanguage = (next: AppLocale) => {
    setLanguage(next)
  }

  const trimmed = query.trim().toLowerCase()
  const visibleCategories = trimmed
    ? CATEGORIES.filter(
        (cat) => t(cat.labelKey).toLowerCase().includes(trimmed) || cat.keywords.includes(trimmed),
      )
    : CATEGORIES

  const activeCat = visibleCategories.some((c) => c.id === category)
    ? category
    : (visibleCategories[0]?.id ?? 'general')

  if (compact) {
    return (
      <div className="flex h-full min-h-0 flex-col gap-3 overflow-auto p-3">
        <label className="flex flex-col gap-1">
          <span className="text-label text-fg-secondary font-medium">{t('settings.language')}</span>
          <select
            aria-label={t('settings.language')}
            value={settings.general.language}
            onChange={(event) => changeLanguage(event.target.value as AppLocale)}
            className={SELECT_CLS}
          >
            {APP_LOCALES.map((loc) => (
              <option key={loc} value={loc}>
                {LOCALE_LABELS[loc]}
              </option>
            ))}
          </select>
        </label>

        {languageChanged && (
          <div
            role="status"
            className="border-line-active bg-elevated flex flex-col gap-1.5 rounded-sm border p-2"
          >
            <p className="text-caption text-fg">{t('settings.restartNotice')}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="h-6 bg-fg text-on-accent self-start rounded-xs px-2 text-xs font-semibold"
            >
              {t('settings.restartNow')}
            </button>
          </div>
        )}

        <div className="flex items-center justify-between gap-2">
          <span className="text-label text-fg">{t('settings.wordWrap')}</span>
          <Toggle
            checked={settings.editor.wordWrap}
            label={t('settings.wordWrap')}
            onChange={(wordWrap) => updateEditor({ wordWrap })}
          />
        </div>

        <div className="flex items-center justify-between gap-2">
          <span className="text-label text-fg">{t('settings.minimap')}</span>
          <Toggle
            checked={settings.editor.minimap}
            label={t('settings.minimap')}
            onChange={(minimap) => updateEditor({ minimap })}
          />
        </div>

        {onOpenFull && (
          <button
            type="button"
            onClick={onOpenFull}
            className="h-control border-line-control bg-card text-label text-fg hover:bg-hover focus-visible:shadow-focus-inset mt-1 rounded-sm border px-2.5 font-medium outline-none"
          >
            {t('settings.openFull')}
          </button>
        )}
      </div>
    )
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-line flex shrink-0 items-center gap-3 border-b px-4 py-2.5">
        <div className="relative flex-1">
          <Search
            aria-hidden="true"
            className="size-icon-sm text-fg-muted pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2"
          />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('settings.search')}
            aria-label={t('settings.search')}
            className="h-control border-line-control bg-input text-body text-fg placeholder:text-fg-muted focus-visible:shadow-focus-inset w-full rounded-sm border pr-3 pl-8 outline-none"
          />
        </div>
        <button
          type="button"
          onClick={resetSettings}
          className="h-control border-line text-label text-fg-secondary hover:bg-hover hover:text-fg focus-visible:shadow-focus-inset flex shrink-0 items-center gap-1.5 rounded-sm border px-2.5 outline-none"
        >
          <RotateCcw aria-hidden="true" className="size-icon-sm" />
          {t('settings.reset')}
        </button>
      </div>

      <div className="flex min-h-0 flex-1">
        <nav
          aria-label={tr('Settings categories')}
          className="border-line w-48 shrink-0 overflow-y-auto border-r p-2"
        >
          {visibleCategories.length === 0 ? (
            <p className="text-label text-fg-muted px-2 py-3">{t('settings.noMatches')}</p>
          ) : (
            <ul className="flex flex-col gap-0.5">
              {visibleCategories.map((cat) => {
                const Icon = cat.icon
                const selected = cat.id === activeCat
                return (
                  <li key={cat.id}>
                    <button
                      type="button"
                      aria-current={selected ? 'page' : undefined}
                      onClick={() => setCategory(cat.id)}
                      className={cx(
                        'h-row text-label focus-visible:shadow-focus-inset flex w-full items-center gap-2 rounded-sm px-2.5 text-left outline-none',
                        selected
                          ? 'bg-selected text-fg font-medium'
                          : 'text-fg-secondary hover:bg-hover hover:text-fg',
                      )}
                    >
                      <Icon aria-hidden="true" className="size-icon-sm shrink-0" />
                      <span className="truncate">{t(cat.labelKey)}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </nav>

        <div className="min-w-0 flex-1 overflow-y-auto px-5 py-3">
          {activeCat === 'general' && (
            <div>
              <Row
                title={t('settings.language')}
                description={t('settings.languageDesc')}
                control={
                  <select
                    aria-label={t('settings.language')}
                    value={settings.general.language}
                    onChange={(event) => changeLanguage(event.target.value as AppLocale)}
                    className={SELECT_CLS}
                  >
                    {APP_LOCALES.map((loc) => (
                      <option key={loc} value={loc}>
                        {LOCALE_LABELS[loc]}
                      </option>
                    ))}
                  </select>
                }
              />
              {languageChanged && (
                <div
                  role="status"
                  className="border-line-active bg-elevated my-2 flex items-center justify-between gap-3 rounded-sm border px-3 py-2"
                >
                  <p className="text-label text-fg">{t('settings.restartNotice')}</p>
                  <button
                    type="button"
                    onClick={() => window.location.reload()}
                    className="h-control bg-fg text-on-accent shrink-0 rounded-sm px-3 text-xs font-semibold"
                  >
                    {t('settings.restartNow')}
                  </button>
                </div>
              )}
              <Row
                title={t('settings.autoSave')}
                description={t('settings.autoSaveDesc')}
                control={
                  <Toggle
                    checked={settings.general.autoSave}
                    label={t('settings.autoSave')}
                    onChange={(autoSave) => updateGeneral({ autoSave })}
                  />
                }
              />
              <Row
                title={t('settings.restoreSession')}
                description={t('settings.restoreSessionDesc')}
                control={
                  <Toggle
                    checked={settings.general.restoreSession}
                    label={t('settings.restoreSession')}
                    onChange={(restoreSession) => updateGeneral({ restoreSession })}
                  />
                }
              />
            </div>
          )}

          {activeCat === 'appearance' && (
            <div>
              <Row
                title={t('settings.accentColor')}
                control={
                  <select
                    aria-label={t('settings.accentColor')}
                    value={settings.appearance.accent}
                    onChange={(event) =>
                      updateAppearance({ accent: event.target.value as AccentColor })
                    }
                    className={SELECT_CLS}
                  >
                    {ACCENT_COLORS.map((color) => (
                      <option key={color} value={color}>
                        {color[0]?.toUpperCase()}
                        {color.slice(1)}
                      </option>
                    ))}
                  </select>
                }
              />
              <Row
                title={t('settings.reducedMotion')}
                control={
                  <select
                    aria-label={t('settings.reducedMotion')}
                    value={settings.appearance.reducedMotion}
                    onChange={(event) =>
                      setReducedMotion(
                        event.target.value as AppSettings['appearance']['reducedMotion'],
                      )
                    }
                    className={SELECT_CLS}
                  >
                    <option value="system">{tr('System')}</option>
                    <option value="on">{tr('On')}</option>
                    <option value="off">{tr('Off')}</option>
                  </select>
                }
              />
              <Row
                title={t('settings.density')}
                control={
                  <select
                    aria-label={t('settings.density')}
                    value={settings.appearance.density}
                    onChange={(event) =>
                      updateAppearance({ density: event.target.value as UiDensity })
                    }
                    className={SELECT_CLS}
                  >
                    {UI_DENSITIES.map((d) => (
                      <option key={d} value={d}>
                        {d[0]?.toUpperCase()}
                        {d.slice(1)}
                      </option>
                    ))}
                  </select>
                }
              />
            </div>
          )}

          {activeCat === 'editor' && (
            <div>
              <Row
                title={t('settings.fontSize')}
                control={
                  <input
                    type="number"
                    min={8}
                    max={32}
                    aria-label={t('settings.fontSize')}
                    value={settings.editor.fontSize}
                    onChange={(event) => {
                      const v = Number(event.target.value)
                      if (v >= 8 && v <= 32) updateEditor({ fontSize: v })
                    }}
                    className={cx(SELECT_CLS, 'w-20')}
                  />
                }
              />
              <Row
                title={t('settings.tabSize')}
                control={
                  <select
                    aria-label={t('settings.tabSize')}
                    value={settings.editor.tabSize}
                    onChange={(event) => updateEditor({ tabSize: Number(event.target.value) })}
                    className={SELECT_CLS}
                  >
                    {[2, 4, 8].map((n) => (
                      <option key={n} value={n}>
                        {n} {tr('spaces')}
                      </option>
                    ))}
                  </select>
                }
              />
              <Row
                title={t('settings.wordWrap')}
                control={
                  <Toggle
                    checked={settings.editor.wordWrap}
                    label={t('settings.wordWrap')}
                    onChange={(wordWrap) => updateEditor({ wordWrap })}
                  />
                }
              />
              <Row
                title={t('settings.minimap')}
                control={
                  <Toggle
                    checked={settings.editor.minimap}
                    label={t('settings.minimap')}
                    onChange={(minimap) => updateEditor({ minimap })}
                  />
                }
              />
              <Row
                title={t('settings.lineNumbers')}
                control={
                  <Toggle
                    checked={settings.editor.lineNumbers}
                    label={t('settings.lineNumbers')}
                    onChange={(lineNumbers) => updateEditor({ lineNumbers })}
                  />
                }
              />
              <Row
                title={t('settings.fontLigatures')}
                control={
                  <Toggle
                    checked={settings.editor.fontLigatures}
                    label={t('settings.fontLigatures')}
                    onChange={(fontLigatures) => updateEditor({ fontLigatures })}
                  />
                }
              />
            </div>
          )}

          {activeCat === 'workspace' && (
            <div>
              <Row
                title={t('settings.resetLayout')}
                description={tr(
                  'Restores Split View and automatic panel sizes while preserving your saved Custom Layout.',
                )}
                control={
                  <button
                    type="button"
                    onClick={resetLayout}
                    className="h-control border-line-control bg-card text-label text-fg hover:bg-hover rounded-sm border px-3"
                  >
                    {tr('Reset Layout')}
                  </button>
                }
              />
            </div>
          )}

          {activeCat === 'ai' && (
            <div>
              {aiProvidersSlot ?? (
                <p className="text-body text-fg-secondary py-2">
                  {tr(
                    'Configure AI providers in the AI & Models section. API keys are encrypted in the main process via system safeStorage.',
                  )}
                </p>
              )}
            </div>
          )}

          {activeCat === 'skills' && (
            <div className="text-body text-fg-secondary space-y-2 py-2">
              <p>
                {tr(
                  'Installed skills live in your local Planeto user directory (Global) or inside',
                )}
                <code className="text-fg mx-1">.planeto/skills/</code> {tr('(Project).')}
              </p>
              <p>
                {tr(
                  'Executable scripts inside imported skills are never executed automatically by PlanetoIDE.',
                )}
              </p>
            </div>
          )}

          {activeCat === 'terminal' && (
            <div className="text-body text-fg-secondary space-y-2 py-2">
              <p>
                {tr(
                  'Terminal shells are started only on explicit user action inside an opened folder. Shell profiles are detected automatically (PowerShell / Command Prompt on Windows).',
                )}
              </p>
            </div>
          )}

          {activeCat === 'music' && (
            <div>
              <Row
                title={tr('Default Volume')}
                control={
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    aria-label={tr('Music default volume')}
                    value={settings.music.volume}
                    onChange={(event) => updateMusic({ volume: event.target.valueAsNumber })}
                  />
                }
              />
              <Row
                title={tr('Dock Mini Player under Live Preview')}
                control={
                  <Toggle
                    checked={settings.music.docked}
                    label={tr('Dock Mini Player')}
                    onChange={(docked) => updateMusic({ docked })}
                  />
                }
              />
            </div>
          )}

          {activeCat === 'discord' && <DiscordSettings Row={Row} Toggle={Toggle} />}

          {activeCat === 'shortcuts' && (
            <dl className="text-body">
              {shortcutsList.map(([name, keys]) => (
                <div key={name} className="border-line flex justify-between gap-3 border-b py-1.5">
                  <dt className="min-w-0">{name}</dt>
                  <dd className="text-fg-secondary shrink-0 font-mono text-xs">{keys}</dd>
                </div>
              ))}
            </dl>
          )}

          {activeCat === 'privacy' && (
            <div className="text-body text-fg-secondary space-y-2 py-2">
              <p className="text-fg font-medium">{tr('Active Security Boundaries')}</p>
              <ul className="list-disc space-y-1 pl-5">
                <li>
                  {tr('Renderer runs with contextIsolation, sandbox and webSecurity enabled.')}
                </li>
                <li>
                  {tr(
                    'API keys are encrypted in Electron main process (safeStorage), never in localStorage.',
                  )}
                </li>
                <li>
                  {tr(
                    'Live Preview runs in an opaque-origin sandboxed iframe without network access.',
                  )}
                </li>
                <li>
                  {tr(
                    'Opened projects are treated as untrusted until explicitly trusted for Git or LSP.',
                  )}
                </li>
              </ul>
            </div>
          )}

          {activeCat === 'updates' && (
            <UpdatesSettings Row={Row} Toggle={Toggle} selectClass={SELECT_CLS} />
          )}

          {activeCat === 'about' && (
            <div className="py-2">
              <AboutDetails />
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
