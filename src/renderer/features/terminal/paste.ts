/** What of a clipboard text may reach a shell, and when the user has to agree first. */

export interface PastePlan {
  /** The text without control characters other than tab, CR and LF. */
  readonly text: string
  readonly lines: number
  readonly removedControls: boolean
  readonly needsConfirmation: boolean
}

/** C0 (ESC included), DEL and C1; tab, CR and LF are ordinary text. */
function isForbidden(character: string): boolean {
  const code = character.charCodeAt(0)
  if (code === 0x09 || code === 0x0a || code === 0x0d) return false
  return code < 0x20 || (code >= 0x7f && code <= 0x9f)
}

/**
 * Bracketed paste does not lift the confirmation: the running program only claims to support it, and
 * an ESC in the text could end the bracket early.
 */
export function planPaste(clipboard: string): PastePlan {
  const text = Array.from(clipboard)
    .filter((character) => !isForbidden(character))
    .join('')
  const lines = text.split(/\r\n|\r|\n/).length
  const removedControls = text.length !== clipboard.length
  return { text, lines, removedControls, needsConfirmation: removedControls || lines > 1 }
}
