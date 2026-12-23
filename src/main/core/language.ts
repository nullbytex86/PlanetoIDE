import type { AppLocale } from '@shared/types'

/** The language picked in the settings. The renderer reports it at startup and on every change. */
let language: AppLocale = 'en'

export function setUiLanguage(next: AppLocale): void {
  language = next
}

export function isPolishUi(): boolean {
  return language === 'pl'
}
