import { isMac } from '../../platform'

type KeyStroke = Pick<
  KeyboardEvent,
  'code' | 'altKey' | 'shiftKey' | 'ctrlKey' | 'metaKey' | 'getModifierState'
>

/**
 * `ZEN_SHORTCUT` (Alt+Shift+Z). xterm would send it to the shell as an escape sequence and stop the
 * event, so the terminal has to leave it to the app. AltGr stays usable for typing.
 */
export function isZenStroke(event: KeyStroke): boolean {
  return (
    event.code === 'KeyZ' &&
    event.altKey &&
    event.shiftKey &&
    !event.ctrlKey &&
    !event.metaKey &&
    // Option counts as AltGr on macOS.
    (isMac || !event.getModifierState('AltGraph'))
  )
}
