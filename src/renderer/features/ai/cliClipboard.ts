/** Clipboard, paste sanitization, and image path helpers for the AI CLI terminal. */
import { isMac } from '../../platform'
import { isZenStroke } from '../terminal/keys'

const DIRECT_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp'])

/** C0 (ESC included), DEL and C1; tab, CR and LF are ordinary text. */
function isForbiddenControl(character: string): boolean {
  const code = character.charCodeAt(0)
  if (code === 0x09 || code === 0x0a || code === 0x0d) return false
  return code < 0x20 || (code >= 0x7f && code <= 0x9f)
}

/**
 * Removes control characters (including ESC) so pasted multi-line text cannot inject escape
 * sequences or terminate bracketed paste (`\x1b[200~...\x1b[201~`) early.
 */
export function sanitizeCliPaste(text: string): string {
  return Array.from(text)
    .filter((character) => !isForbiddenControl(character))
    .join('')
}

/** Quotes a saved image path when it contains whitespace or shell-special characters. */
export function formatCliImagePath(filePath: string): string {
  if (!/[\s"'`$&|;<>()^]/.test(filePath)) return filePath
  return `"${filePath.replaceAll('"', '\\"')}"`
}

/** Extracts image files from a clipboard or drag-and-drop DataTransfer. */
export function extractClipboardImages(data: DataTransfer | null): File[] {
  if (!data) return []
  const files: File[] = []
  if (data.items && data.items.length > 0) {
    for (const item of Array.from(data.items)) {
      if (item.kind !== 'file' || !item.type.startsWith('image/')) continue
      const file = item.getAsFile()
      if (file) files.push(file)
    }
    if (files.length > 0) return files
  }
  return Array.from(data.files ?? []).filter((file) => file.type.startsWith('image/'))
}

function readAsDataUrl(file: File): Promise<string | null> {
  return new Promise((resolve) => {
    const reader = new FileReader()
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null)
    reader.onerror = () => resolve(null)
    reader.readAsDataURL(file)
  })
}

/** Encodes a pasted or dropped image file into a supported `data:image/...;base64,...` URL. */
export async function imageFileToDataUrl(file: File): Promise<string | null> {
  if (DIRECT_IMAGE_TYPES.has(file.type)) {
    return readAsDataUrl(file)
  }
  try {
    const bitmap = await createImageBitmap(file)
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, bitmap.width)
    canvas.height = Math.max(1, bitmap.height)
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0)
    bitmap.close()
    return canvas.toDataURL('image/png')
  } catch {
    return null
  }
}

export type CliKeyStroke = Pick<
  KeyboardEvent,
  | 'type'
  | 'code'
  | 'key'
  | 'ctrlKey'
  | 'shiftKey'
  | 'altKey'
  | 'metaKey'
  | 'preventDefault'
  | 'getModifierState'
>

/**
 * Custom key handler for xterm.js in the AI CLI panel.
 * Returns `false` when the browser/app should handle the key instead of xterm sending it to PTY.
 */
export function handleCliKeyEvent(
  event: CliKeyStroke,
  hasSelection: () => boolean,
  execCopy: () => void,
  mac = isMac,
): boolean {
  if (isZenStroke(event)) return false
  if (event.altKey || event.metaKey) return true

  // Shift+Insert: let browser fire native paste.
  if (!event.ctrlKey && event.shiftKey && event.code === 'Insert') {
    return false
  }

  if (!event.ctrlKey) return true

  // Left to the app: toggle bottom terminal.
  if (event.code === 'Backquote') return false

  // Copy and paste use Cmd on macOS. Some CLIs paste an image on Ctrl+V.
  if (mac) return true

  // Ctrl+V and Ctrl+Shift+V: let browser fire the native `paste` event handled on the host.
  if (event.code === 'KeyV') return false

  // Ctrl+C copies when text is selected and sends SIGINT otherwise; Ctrl+Shift+C always copies.
  if (event.code === 'KeyC') {
    if (hasSelection()) {
      if (event.shiftKey && event.type === 'keydown') {
        event.preventDefault()
        execCopy()
      }
      return false
    }
    return !event.shiftKey
  }

  // Ctrl+Insert copies when text is selected.
  if (!event.shiftKey && event.code === 'Insert' && hasSelection()) {
    if (event.type === 'keydown') {
      event.preventDefault()
      execCopy()
    }
    return false
  }

  return true
}
