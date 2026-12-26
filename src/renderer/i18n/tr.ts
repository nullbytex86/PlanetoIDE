import { shortcutLabel } from '../platform'
import { useSettingsStore } from '../state/settingsStore'
import { PL_TEXT } from './plText'

/**
 * Translates an English UI string. The English text is the key, so the English UI
 * is unchanged and a missing translation falls back to English. `{0}`, `{1}`
 * are replaced with `args`. A language change reloads the window, so callers may
 * evaluate this at module load.
 */
/** One, few (2-4) and many, keyed by the English noun. */
const NOUNS: Readonly<Record<string, readonly [string, string, string]>> = {
  error: ['błąd', 'błędy', 'błędów'],
  warning: ['ostrzeżenie', 'ostrzeżenia', 'ostrzeżeń'],
  info: ['informacja', 'informacje', 'informacji'],
  hint: ['wskazówka', 'wskazówki', 'wskazówek'],
  result: ['wynik', 'wyniki', 'wyników'],
  file: ['plik', 'pliki', 'plików'],
  match: ['trafienie', 'trafienia', 'trafień'],
}

const isPolish = () => useSettingsStore.getState().settings.general.language === 'pl'

/** "5 plików" in Polish; `undefined` when English wording applies. */
export function polishCount(count: number, noun: string): string | undefined {
  const forms = NOUNS[noun]
  if (!forms || !isPolish()) return undefined
  const last = count % 10
  const teens = count % 100 >= 12 && count % 100 <= 14
  const form = count === 1 ? forms[0] : last >= 2 && last <= 4 && !teens ? forms[1] : forms[2]
  return `${count} ${form}`
}

export function tr(text: string, ...args: unknown[]): string {
  const template = shortcutLabel(isPolish() ? (PL_TEXT[text] ?? text) : text)
  return args.length === 0
    ? template
    : template.replace(/\{(\d+)\}/g, (match, index: string) =>
        Number(index) < args.length ? String(args[Number(index)]) : match,
      )
}
