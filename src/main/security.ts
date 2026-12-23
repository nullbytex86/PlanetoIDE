/** Session-wide and per-`webContents` restrictions. */
import { app, session } from 'electron'
import { buildRendererCsp } from './core/csp'
import { isAllowedNavigation } from './core/navigation'
import { originOf } from './core/origins'

/** Denies permissions, devices and downloads; in development adds the CSP to Vite responses. */
export function hardenSession(devServer: URL | null): void {
  const { defaultSession } = session
  defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false))
  defaultSession.setPermissionCheckHandler(() => false)
  defaultSession.setDevicePermissionHandler(() => false)
  defaultSession.on('will-download', (event) => event.preventDefault())

  if (devServer === null) return
  const devOrigin = originOf(devServer.href)
  const csp = buildRendererCsp(devServer)
  defaultSession.webRequest.onHeadersReceived((details, callback) => {
    if (originOf(details.url) !== devOrigin) {
      callback({})
      return
    }
    const headers = Object.fromEntries(
      Object.entries(details.responseHeaders ?? {}).filter(
        ([name]) => name.toLowerCase() !== 'content-security-policy',
      ),
    )
    callback({ responseHeaders: { ...headers, 'Content-Security-Policy': [csp] } })
  })
}

/** Restricts every `webContents` ever created. Must be called before the first window. */
export function restrictWebContents(rendererOrigin: string): void {
  app.on('web-contents-created', (_event, contents) => {
    contents.setWindowOpenHandler(() => ({ action: 'deny' }))
    // CSP does not cover WebRTC; without a proxy this leaves it no UDP route out.
    contents.setWebRTCIPHandlingPolicy('disable_non_proxied_udp')
    contents.on('will-attach-webview', (event) => event.preventDefault())
    contents.on('will-frame-navigate', (event) => {
      if (!isAllowedNavigation(event.url, event.isMainFrame, rendererOrigin)) event.preventDefault()
    })
    contents.on('will-redirect', (event) => {
      if (!isAllowedNavigation(event.url, event.isMainFrame, rendererOrigin)) event.preventDefault()
    })
  })
}
