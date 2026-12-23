/** Which navigations are allowed. Pure module (no electron). */
import { originOf, PREVIEW_ORIGIN } from './origins'

/**
 * The main frame stays on the renderer origin (reloads, Vite full reload); subframes may only
 * show the Live Preview. Everything else is blocked.
 */
export function isAllowedNavigation(
  url: string,
  isMainFrame: boolean,
  rendererOrigin: string,
): boolean {
  return originOf(url) === (isMainFrame ? rendererOrigin : PREVIEW_ORIGIN)
}
