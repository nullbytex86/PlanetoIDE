/** Maps custom protocol URLs to files without leaving the served root. Pure module (no electron). */
import { realpath } from 'node:fs/promises'
import { isAbsolute, relative, resolve, sep } from 'node:path'
import { originOf } from './origins'

/** Windows resolves these names to devices in any directory, with or without an extension. */
const RESERVED_DEVICE_NAME = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i

/**
 * Rejects what could escape the root or alias another file on Windows: separators hidden by
 * percent-encoding, drive letters and alternate data streams (`:`), control characters,
 * `.`/`..`, names ending in a dot or space (Windows strips them) and reserved device names.
 */
function isSafeSegment(segment: string): boolean {
  if (/[\\/:]/.test(segment) || /[. ]$/.test(segment)) return false
  if (RESERVED_DEVICE_NAME.test(segment)) return false
  return Array.from(segment).every((char) => char >= ' ')
}

/**
 * Absolute path of the file requested by `requestUrl`, or `null` if the URL does not belong to
 * `origin` or does not name a location strictly inside `rootDir`. A trailing `/` means the
 * `index.html` of that folder.
 * Does not check that the file exists.
 */
export function resolveRequestPath(
  requestUrl: string,
  origin: string,
  rootDir: string,
): string | null {
  if (originOf(requestUrl) !== origin) return null

  let segments: string[]
  try {
    const { pathname } = new URL(requestUrl)
    segments = pathname.split('/').filter(Boolean).map(decodeURIComponent)
    if (pathname.endsWith('/')) segments.push('index.html')
  } catch {
    return null
  }
  if (!segments.every(isSafeSegment)) return null

  const root = resolve(rootDir)
  const target = resolve(root, ...segments)
  return isStrictlyInside(root, target) ? target : null
}

function isStrictlyInside(root: string, target: string): boolean {
  const inside = relative(root, target)
  return inside !== '' && inside !== '..' && !inside.startsWith(`..${sep}`) && !isAbsolute(inside)
}

/**
 * The real location of an existing `filePath`, or `null` if it is missing or a link or junction
 * leads it outside the real `rootDir`.
 */
export async function resolveRealFile(filePath: string, rootDir: string): Promise<string | null> {
  try {
    const [root, target] = await Promise.all([realpath(rootDir), realpath(filePath)])
    return isStrictlyInside(root, target) ? target : null
  } catch {
    return null
  }
}
