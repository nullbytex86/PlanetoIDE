/** UTF-8 text to and from the renderer's form (LF, no BOM). Pure module (no electron). */
import type { EndOfLine } from '@shared/types'

export interface DecodedText {
  readonly content: string
  readonly eol: EndOfLine
  readonly hasBom: boolean
  readonly hasMixedEol: boolean
}

const BOM = [0xef, 0xbb, 0xbf] as const

const PLATFORM_EOL: EndOfLine = process.platform === 'win32' ? 'crlf' : 'lf'

export function normalizeEol(content: string): string {
  return content.replace(/\r\n?/g, '\n')
}

/** `null` for binary content (a NUL byte) and for bytes that are not valid UTF-8. */
export function decodeText(
  bytes: Uint8Array,
  defaultEol: EndOfLine = PLATFORM_EOL,
): DecodedText | null {
  if (bytes.includes(0)) return null
  const hasBom = BOM.every((byte, index) => bytes[index] === byte)
  let text: string
  try {
    // Only the first BOM is stripped here; any further U+FEFF is content and stays.
    text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
      hasBom ? bytes.subarray(BOM.length) : bytes,
    )
  } catch {
    return null
  }

  let crlf = 0
  let lf = 0
  let cr = 0
  for (const [ending] of text.matchAll(/\r\n|\r|\n/g)) {
    if (ending === '\r\n') crlf += 1
    else if (ending === '\n') lf += 1
    else cr += 1
  }
  const eol = crlf === lf ? defaultEol : crlf > lf ? 'crlf' : 'lf'
  return {
    content: normalizeEol(text),
    eol,
    hasBom,
    hasMixedEol: cr > 0 || (crlf > 0 && lf > 0),
  }
}

export function encodeText(content: string, eol: EndOfLine, hasBom: boolean): Buffer {
  const normalized = normalizeEol(content)
  const text = eol === 'crlf' ? normalized.replaceAll('\n', '\r\n') : normalized
  const body = Buffer.from(text, 'utf8')
  return hasBom ? Buffer.concat([Buffer.from(BOM), body]) : body
}
