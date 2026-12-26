/** Which navigations are allowed. Pure module (no electron). */
import { MOBILE_PREVIEW_ORIGIN } from '@shared/mobile'
import { originOf, PREVIEW_ORIGIN } from './origins'

/**
 * The main frame stays on the renderer origin (reloads, Vite full reload); subframes may only
 * show the Live Preview or the phone preview of a mobile app. Everything else is blocked.
 */
export function isAllowedNavigation(
  url: string,
  isMainFrame: boolean,
  rendererOrigin: string,
): boolean {
  const origin = originOf(url)
  if (isMainFrame) return origin === rendererOrigin
  return origin === PREVIEW_ORIGIN || origin === MOBILE_PREVIEW_ORIGIN
}
