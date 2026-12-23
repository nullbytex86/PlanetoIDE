import type { AppLocale } from '@shared/types'
import { useCallback } from 'react'
import { useSettingsStore } from '../state/settingsStore'
import { en, type TranslationKey } from './locales/en'
import { pl } from './locales/pl'

const DICTS: Readonly<Record<AppLocale, Readonly<Record<TranslationKey, string>>>> = { en, pl }

export const LOCALE_LABELS: Readonly<Record<AppLocale, string>> = {
  en: 'English',
  pl: 'Polski',
}

export function translate(locale: AppLocale, key: TranslationKey): string {
  return DICTS[locale]?.[key] ?? en[key]
}

export function useT() {
  const language = useSettingsStore((state) => state.settings.general.language)
  return useCallback((key: TranslationKey) => translate(language, key), [language])
}

export type { TranslationKey }
