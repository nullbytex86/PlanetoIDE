/** `app://` (production renderer) and `planeto-preview://` (isolated Live Preview). */
import { readFile } from 'node:fs/promises'
import { protocol } from 'electron'
import { PREVIEW_SCHEME } from '@shared/preview-protocol'
import { buildPreviewCsp, buildRendererCsp } from './core/csp'
import { contentTypeFor } from './core/mime'
import { APP_ORIGIN, APP_SCHEME, PREVIEW_ORIGIN } from './core/origins'
import { resolveRealFile, resolveRequestPath } from './core/paths'

/** Must run before `app` is ready. */
export function registerSchemes(): void {
  protocol.registerSchemesAsPrivileged([
    { scheme: APP_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true } },
    { scheme: PREVIEW_SCHEME, privileges: { standard: true, secure: true } },
  ])
}

interface ServedRoot {
  readonly scheme: string
  readonly origin: string
  readonly directory: string
  readonly csp: string
}

function serve({ scheme, origin, directory, csp }: ServedRoot): void {
  const headers = {
    'Content-Security-Policy': csp,
    'X-Content-Type-Options': 'nosniff',
  }
  const notFound = (): Response => new Response(null, { status: 404, headers })

  protocol.handle(scheme, async (request) => {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response(null, { status: 405, headers })
    }
    const requested = resolveRequestPath(request.url, origin, directory)
    if (requested === null) return notFound()
    const filePath = await resolveRealFile(requested, directory)
    if (filePath === null) return notFound()
    try {
      const body = await readFile(filePath)
      return new Response(request.method === 'HEAD' ? null : new Uint8Array(body), {
        headers: { ...headers, 'Content-Type': contentTypeFor(requested) },
      })
    } catch {
      return notFound()
    }
  })
}

export function handleProtocols(options: {
  readonly rendererDirectory: string
  readonly previewDirectory: string
  readonly devServer: URL | null
}): void {
  serve({
    scheme: APP_SCHEME,
    origin: APP_ORIGIN,
    directory: options.rendererDirectory,
    csp: buildRendererCsp(),
  })
  serve({
    scheme: PREVIEW_SCHEME,
    origin: PREVIEW_ORIGIN,
    directory: options.previewDirectory,
    csp: buildPreviewCsp(options.devServer),
  })
}
