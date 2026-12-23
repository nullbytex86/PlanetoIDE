import {
  ACCENT_COLORS,
  APP_LOCALES,
  DEFAULT_SETTINGS,
  UI_DENSITIES,
  type AccentColor,
  type AppLocale,
  type AppSettings,
  type UiDensity,
} from '@shared/types'
import { useSyncExternalStore } from 'react'
import { create } from 'zustand'
import { isRecord, parseJson, readStorage, writeStorage } from '../services/storage'

const SETTINGS_STORAGE_KEY = 'planeto.settings'
const SETTINGS_VERSION = 2

const ACCENT_HEX: Readonly<Record<AccentColor, string>> = {
  purple: '#a277ff',
  blue: '#659dff',
  cyan: '#60dff5',
  pink: '#f080cb',
  green: '#48d5a1',
}

function numberIn(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === 'number' && value >= min && value <= max ? value : fallback
}

function booleanOr(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback
}

function isOneOf<T extends string>(value: unknown, allowed: readonly T[]): value is T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value)
}

export function parseSettings(raw: string | null): AppSettings {
  const data = parseJson(raw)
  if (!isRecord(data)) return DEFAULT_SETTINGS
  const version = data['version']
  if (version !== 1 && version !== SETTINGS_VERSION) return DEFAULT_SETTINGS

  const general = isRecord(data['general']) ? data['general'] : {}
  const appearance = isRecord(data['appearance']) ? data['appearance'] : {}
  const editor = isRecord(data['editor']) ? data['editor'] : {}
  const music = isRecord(data['music']) ? data['music'] : {}
  const discord = isRecord(data['discord']) ? data['discord'] : {}
  const motion = appearance['reducedMotion']
  const def = DEFAULT_SETTINGS

  return {
    general: {
      language: isOneOf(general['language'], APP_LOCALES)
        ? general['language']
        : def.general.language,
      autoSave:
        typeof general['autoSave'] === 'boolean' ? general['autoSave'] : def.general.autoSave,
      restoreSession:
        typeof general['restoreSession'] === 'boolean'
          ? general['restoreSession']
          : def.general.restoreSession,
    },
    appearance: {
      theme: 'planeto-dark',
      reducedMotion: motion === 'on' || motion === 'off' ? motion : 'system',
      accent: isOneOf(appearance['accent'], ACCENT_COLORS)
        ? appearance['accent']
        : def.appearance.accent,
      density: isOneOf(appearance['density'], UI_DENSITIES)
        ? appearance['density']
        : def.appearance.density,
      glowIntensity: numberIn(appearance['glowIntensity'], 0, 1.5, def.appearance.glowIntensity),
    },
    editor: {
      fontSize: numberIn(editor['fontSize'], 8, 32, def.editor.fontSize),
      tabSize: numberIn(editor['tabSize'], 1, 8, def.editor.tabSize),
      wordWrap: typeof editor['wordWrap'] === 'boolean' ? editor['wordWrap'] : def.editor.wordWrap,
      minimap: typeof editor['minimap'] === 'boolean' ? editor['minimap'] : def.editor.minimap,
      lineNumbers:
        typeof editor['lineNumbers'] === 'boolean' ? editor['lineNumbers'] : def.editor.lineNumbers,
      fontLigatures:
        typeof editor['fontLigatures'] === 'boolean'
          ? editor['fontLigatures']
          : def.editor.fontLigatures,
    },
    music: {
      docked: typeof music['docked'] === 'boolean' ? music['docked'] : def.music.docked,
      volume: numberIn(music['volume'], 0, 1, def.music.volume),
    },
    discord: {
      enabled: booleanOr(discord['enabled'], def.discord.enabled),
      shareProject: booleanOr(discord['shareProject'], def.discord.shareProject),
      shareFile: booleanOr(discord['shareFile'], def.discord.shareFile),
      showLanguage: booleanOr(discord['showLanguage'], def.discord.showLanguage),
      showActivity: booleanOr(discord['showActivity'], def.discord.showActivity),
      showElapsed: booleanOr(discord['showElapsed'], def.discord.showElapsed),
      showAiModel: booleanOr(discord['showAiModel'], def.discord.showAiModel),
      shareRepository: booleanOr(discord['shareRepository'], def.discord.shareRepository),
    },
  }
}

function applySettingsToDom(settings: AppSettings): void {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  root.lang = settings.general.language
  root.dataset['density'] = settings.appearance.density
  root.style.setProperty('--accent-purple', ACCENT_HEX[settings.appearance.accent])
}

interface SettingsState {
  readonly settings: AppSettings
  setLanguage(language: AppLocale): void
  updateGeneral(patch: Partial<AppSettings['general']>): void
  setReducedMotion(value: AppSettings['appearance']['reducedMotion']): void
  updateAppearance(patch: Partial<AppSettings['appearance']>): void
  updateEditor(patch: Partial<AppSettings['editor']>): void
  updateMusic(patch: Partial<AppSettings['music']>): void
  updateDiscord(patch: Partial<AppSettings['discord']>): void
  resetSettings(): void
}

const initialSettings = parseSettings(readStorage(SETTINGS_STORAGE_KEY))
applySettingsToDom(initialSettings)

export const useSettingsStore = create<SettingsState>()((set) => ({
  settings: initialSettings,
  setLanguage: (language) =>
    set(({ settings }) => ({
      settings: { ...settings, general: { ...settings.general, language } },
    })),
  updateGeneral: (patch) =>
    set(({ settings }) => ({
      settings: { ...settings, general: { ...settings.general, ...patch } },
    })),
  setReducedMotion: (reducedMotion) =>
    set(({ settings }) => ({
      settings: { ...settings, appearance: { ...settings.appearance, reducedMotion } },
    })),
  updateAppearance: (patch) =>
    set(({ settings }) => ({
      settings: { ...settings, appearance: { ...settings.appearance, ...patch } },
    })),
  updateEditor: (patch) =>
    set(({ settings }) => ({
      settings: { ...settings, editor: { ...settings.editor, ...patch } },
    })),
  updateMusic: (patch) =>
    set(({ settings }) => ({
      settings: { ...settings, music: { ...settings.music, ...patch } },
    })),
  updateDiscord: (patch) =>
    set(({ settings }) => ({
      settings: { ...settings, discord: { ...settings.discord, ...patch } },
    })),
  resetSettings: () => set({ settings: DEFAULT_SETTINGS }),
}))

useSettingsStore.subscribe(({ settings }) => {
  applySettingsToDom(settings)
  writeStorage(SETTINGS_STORAGE_KEY, JSON.stringify({ version: SETTINGS_VERSION, ...settings }))
})

const motionQuery = '(prefers-reduced-motion: reduce)'

function subscribeToMotion(onChange: () => void): () => void {
  const media = window.matchMedia(motionQuery)
  media.addEventListener('change', onChange)
  return () => media.removeEventListener('change', onChange)
}

/** The setting resolved against the system preference (for Motion and the Live Preview). */
export function useResolvedReducedMotion(): boolean {
  const setting = useSettingsStore((state) => state.settings.appearance.reducedMotion)
  const system = useSyncExternalStore(
    subscribeToMotion,
    () => window.matchMedia(motionQuery).matches,
  )
  return setting === 'system' ? system : setting === 'on'
}

export type { AccentColor, AppLocale, UiDensity }
