/** Origins the main process trusts. Pure module (no electron). */
import { PREVIEW_DEMO_HOST, PREVIEW_SCHEME } from '@shared/preview-protocol'

/** Scheme serving the production renderer, without `://`. */
export const APP_SCHEME = 'app'
export const APP_HOST = 'renderer'
export const APP_ORIGIN = `${APP_SCHEME}://${APP_HOST}`
export const APP_ENTRY_URL = `${APP_ORIGIN}/index.html`

export const PREVIEW_ORIGIN = `${PREVIEW_SCHEME}://${PREVIEW_DEMO_HOST}`

const LOOPBACK_HOSTS: ReadonlySet<string> = new Set(['localhost', '127.0.0.1', '[::1]'])

/**
 * `scheme://host[:port]` of a URL, or `null` if it cannot be parsed or carries credentials.
 * `URL.origin` is not used: outside the browser it is `"null"` for custom schemes.
 */
export function originOf(url: string): string | null {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return null
  }
  if (parsed.username !== '' || parsed.password !== '' || parsed.host === '') return null
  return `${parsed.protocol}//${parsed.host}`
}

/**
 * The Vite dev server URL, accepted only for an unpackaged app and a loopback http(s) address.
 * Anything else yields `null`, so the app falls back to the bundled renderer.
 */
export function resolveDevServerUrl(value: string | undefined, isPackaged: boolean): URL | null {
  if (isPackaged || value === undefined || originOf(value) === null) return null
  const url = new URL(value)
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
  return LOOPBACK_HOSTS.has(url.hostname) ? url : null
}
