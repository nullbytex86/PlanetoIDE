/** Content Security Policy strings, delivered as response headers. Pure module (no electron). */
import { MOBILE_PREVIEW_ORIGIN } from '@shared/mobile'
import { APP_ORIGIN, PREVIEW_ORIGIN } from './origins'

type Directives = Readonly<Record<string, readonly string[]>>

function serialize(directives: Directives): string {
  return Object.entries(directives)
    .map(([name, sources]) => [name, ...sources].join(' '))
    .join('; ')
}

/**
 * Policy of the renderer. `devServer` must come from `resolveDevServerUrl`; it adds only what
 * Vite HMR needs: the inline React Refresh preamble and the HMR WebSocket.
 */
export function buildRendererCsp(devServer: URL | null = null): string {
  const script = ["'self'"]
  // The second source only tells whether the server of the phone preview answers already.
  const connect = ["'self'", MOBILE_PREVIEW_ORIGIN]
  if (devServer !== null) {
    script.push("'unsafe-inline'")
    connect.push(`${devServer.protocol === 'https:' ? 'wss:' : 'ws:'}//${devServer.host}`)
  }
  return serialize({
    'default-src': ["'self'"],
    'script-src': script,
    // Monaco and React/Motion set inline styles.
    'style-src': ["'self'", "'unsafe-inline'"],
    'font-src': ["'self'"],
    'img-src': ["'self'", 'data:'],
    'media-src': ["'self'", 'data:', 'blob:'],
    'worker-src': ["'self'"],
    'connect-src': connect,
    'frame-src': [PREVIEW_ORIGIN, MOBILE_PREVIEW_ORIGIN],
    'object-src': ["'none'"],
    'base-uri': ["'none'"],
    'form-action': ["'none'"],
    'frame-ancestors': ["'none'"],
  })
}

/**
 * Policy of the Live Preview documents: the user's own pages, after their consent. Sources name the
 * preview origin instead of `'self'` because the iframe has an opaque origin. Ordinary web pages
 * need inline code and HTTPS resources; plugins, forms, nested frames and the IDE stay out of reach.
 */
export function buildPreviewCsp(devServer: URL | null = null): string {
  const own = PREVIEW_ORIGIN
  const embedder = devServer === null ? APP_ORIGIN : `${devServer.protocol}//${devServer.host}`
  const resources = [own, 'https:', 'data:', 'blob:']
  return serialize({
    'default-src': [own],
    'script-src': [own, 'https:', 'blob:', "'unsafe-inline'", "'unsafe-eval'"],
    'style-src': [own, 'https:', "'unsafe-inline'"],
    'img-src': resources,
    'font-src': resources,
    'media-src': resources,
    'connect-src': resources,
    'worker-src': [own, 'blob:'],
    'frame-src': ["'none'"],
    'object-src': ["'none'"],
    'base-uri': [own],
    'form-action': ["'none'"],
    'frame-ancestors': [embedder],
    // Keeps the document sandboxed even if it is ever loaded outside the IDE's iframe.
    sandbox: ['allow-scripts'],
  })
}
