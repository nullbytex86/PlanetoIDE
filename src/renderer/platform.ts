/** What differs in the interface on macOS: the primary modifier and the names of the keys. */

export const isMac = typeof navigator !== 'undefined' && navigator.userAgent.includes('Macintosh')

type Modifiers = Pick<KeyboardEvent, 'ctrlKey' | 'metaKey'>

/** Ctrl alone, or Cmd alone on macOS, where Ctrl belongs to the shell and to text fields. */
export function hasPrimaryModifier(event: Modifiers, mac = isMac): boolean {
  return mac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey
}

const SYMBOLS: Readonly<Record<string, string>> = {
  Ctrl: '⌘',
  Alt: '⌥',
  Shift: '⇧',
  Left: '←',
  Right: '→',
  Up: '↑',
  Down: '↓',
  Enter: '↩',
}
const MODIFIER_ORDER = '⌃⌥⇧⌘'

/** Shortcuts that are not the same keys with Cmd in place of Ctrl. */
const MAC_KEYS: Readonly<Record<string, string>> = {
  // Cmd+` switches between the windows of an app.
  'Ctrl+`': '⌃`',
  'Ctrl+Y': '⇧⌘Z',
  // Cmd+H hides the app.
  'Ctrl+H': '⌥⌘F',
  'Ctrl+G': '⌃G',
  'Ctrl+M': '⌃⇧M',
  // Option with an arrow moves by words in every text field.
  'Alt+Left': '⌃-',
  'Alt+Right': '⌃⇧-',
  'Shift+Alt+Left': '⌃⇧⌘←',
  'Shift+Alt+Right': '⌃⇧⌘→',
}

const COMBINATION = /(?:(?:Ctrl|Alt|Shift)\+)+(?:Page(?:Up|Down)|F\d+|[A-Z][a-z]+|[A-Z0-9]|[`,=-])/g

/** Rewrites the key combinations in a text for macOS: "Close (Ctrl+W)" to "Close (⌘W)". */
export function shortcutLabel(text: string, mac = isMac): string {
  if (!mac) return text
  return text.replace(COMBINATION, (keys) => {
    const known = MAC_KEYS[keys]
    if (known !== undefined) return known
    const parts = keys.split('+').map((key) => SYMBOLS[key] ?? key)
    const key = parts.pop() ?? ''
    const order = (symbol: string) => MODIFIER_ORDER.indexOf(symbol)
    return parts.sort((a, b) => order(a) - order(b)).join('') + key
  })
}
