/**
 * URL contract of the Live Preview. Pure module, no dependencies.
 *
 * The preview shows the files of the open folder inside a sandboxed iframe with an opaque origin.
 * The page cannot reach the IDE, and the IDE sends it no messages.
 */

/** Custom scheme registered by main, without `://`. */
export const PREVIEW_SCHEME = 'planeto-preview'

/** The only host the scheme serves: whichever folder the user started the preview for. */
export const PREVIEW_HOST = 'project'

export const PREVIEW_ORIGIN = `${PREVIEW_SCHEME}://${PREVIEW_HOST}`

export function isPreviewablePage(path: string): boolean {
  return /\.html?$/i.test(path)
}

/**
 * Value for `iframe.src` from a workspace path. `revision` changes the URL, so the frame loads the
 * page again after the files changed.
 */
export function buildPreviewUrl(path: string, revision: number): string {
  const encoded = path.split('/').map(encodeURIComponent).join('/')
  return `${PREVIEW_ORIGIN}/${encoded}?v=${revision}`
}
