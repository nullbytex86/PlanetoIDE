/** `app://` (production renderer) and `planeto-preview://` (isolated Live Preview). */
import { readFile } from 'node:fs/promises'
import { protocol } from 'electron'
import { PREVIEW_SCHEME } from '@shared/preview-protocol'
import { buildPreviewCsp, buildRendererCsp } from './core/csp'
import { contentTypeFor } from './core/mime'
import { APP_ORIGIN, APP_SCHEME } from './core/origins'
import { resolveRealFile, resolveRequestPath } from './core/paths'
import type { ServedFile } from './preview'

/** Must run before `app` is ready. */
export function registerSchemes(): void {
  protocol.registerSchemesAsPrivileged([
    { scheme: APP_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true } },
    // The preview has an opaque origin: its module scripts and `fetch` are CORS requests.
    {
      scheme: PREVIEW_SCHEME,
      privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true },
    },
  ])
}

function serve(
  scheme: string,
  resolveFile: (requestUrl: string) => Promise<ServedFile | null>,
  headers: Readonly<Record<string, string>>,
): void {
  const notFound = (): Response => new Response(null, { status: 404, headers })

  protocol.handle(scheme, async (request) => {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response(null, { status: 405, headers })
    }
    const file = await resolveFile(request.url)
    if (file === null) return notFound()
    try {
      const body = await readFile(file.filePath)
      return new Response(request.method === 'HEAD' ? null : new Uint8Array(body), {
        headers: { ...headers, 'Content-Type': contentTypeFor(file.name) },
      })
    } catch {
      return notFound()
    }
  })
}

export function handleProtocols(options: {
  readonly rendererDirectory: string
  readonly previewFile: (requestUrl: string) => Promise<ServedFile | null>
  readonly devServer: URL | null
}): void {
  const root = options.rendererDirectory
  serve(
    APP_SCHEME,
    async (url) => {
      const name = resolveRequestPath(url, APP_ORIGIN, root)
      if (name === null) return null
      const filePath = await resolveRealFile(name, root)
      return filePath === null ? null : { filePath, name }
    },
    { 'Content-Security-Policy': buildRendererCsp(), 'X-Content-Type-Options': 'nosniff' },
  )
  serve(PREVIEW_SCHEME, options.previewFile, {
    'Content-Security-Policy': buildPreviewCsp(options.devServer),
    'X-Content-Type-Options': 'nosniff',
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': 'no-store',
  })
}
