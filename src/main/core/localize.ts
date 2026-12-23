/** A text of the main process in the interface language. Pure module (no electron). */
import { isPolishUi } from './language'
import { POLISH, POLISH_PATTERNS } from './polish'

/** Unknown texts, and texts that are already Polish, are returned as they are. */
export function localize(text: string): string {
  if (!isPolishUi()) return text
  const exact = Object.hasOwn(POLISH, text) ? POLISH[text] : undefined
  if (exact !== undefined) return exact
  for (const [pattern, translate] of POLISH_PATTERNS) {
    const match = pattern.exec(text)
    if (match) return translate(...match.slice(1))
  }
  return text
}
