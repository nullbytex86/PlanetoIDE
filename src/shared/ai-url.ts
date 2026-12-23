/** Where an AI provider's requests go, and whether an API key may travel there. */

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]'])

function parse(url: string): URL | null {
  try {
    return new URL(url)
  } catch {
    return null
  }
}

/** `true` when a key saved for `before` must not be sent to `after`. */
export function changesServer(before: string, after: string): boolean {
  if (before === after) return false
  const from = parse(before)
  // An address that does not parse names no server that a saved key could belong to.
  return from === null || from.origin !== parse(after)?.origin
}

/** HTTPS, or plain HTTP that never leaves this computer. */
export function canCarryKey(url: string): boolean {
  const parsed = parse(url)
  if (parsed === null) return false
  if (parsed.protocol === 'https:') return true
  return parsed.protocol === 'http:' && LOOPBACK.has(parsed.hostname)
}
