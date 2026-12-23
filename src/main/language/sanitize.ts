/**
 * Server texts (diagnostics, hover, details) can quote absolute paths. None may reach the
 * renderer. Pure module.
 */
import { LANGUAGE_LIMITS } from '@shared/language'

export interface KnownDirectory {
  readonly path: string
  readonly label: string
}

function directoryPattern(directory: string): RegExp {
  const parts = directory
    .split(/[\\/]+/)
    .filter((part) => part !== '')
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  // Group 1 is the rest of the path, rewritten with forward slashes.
  const rest = '((?:[\\\\/]+[^\\\\/\'"`\\s()\\[\\]:,;]+)*)'
  return new RegExp(`${parts.join('[\\\\/]+')}(?![^\\\\/'"\`\\s)\\]:,;.])${rest}`, 'gi')
}

// The label excludes `[` and the target is bounded, so that no start scans the whole text.
const FILE_LINK = /\[([^[\]]*)\]\(<?file:[^)\n]{0,4096}\)/gi
const FILE_URI = /file:\/\/[^\s'"`<>)\]]*/gi
const QUOTED_PATH = /(['"`])((?:[A-Za-z]:[\\/]|\\\\)[^'"`\n]*)\1/g
const BARE_PATH = /(?<![A-Za-z0-9])(?:[A-Za-z]:[\\/]|\\\\[^\\\s]+\\)[^\s'"`<>()|*?]*/g

/** No pattern sees more than this. Above the output limit, because paths get shorter. */
const MAX_INPUT_CHARS = 2 * LANGUAGE_LIMITS.textChars
/** How far before the cut a path may begin and still be split by it. */
const CUT_TAIL_CHARS = 4096
const PATH_START = /[A-Za-z]:[\\/]|\\\\|file:/i

/** A path split by the cut would escape the patterns, so it is dropped as a whole. */
function bounded(text: string): string {
  if (text.length <= MAX_INPUT_CHARS) return text
  const cut = text.slice(0, MAX_INPUT_CHARS)
  const tail = MAX_INPUT_CHARS - CUT_TAIL_CHARS
  const found = PATH_START.exec(cut.slice(tail))
  return found ? cut.slice(0, tail + found.index) : cut
}

function shortened(path: string): string {
  const parts = path.split(/[\\/]+/).filter((part) => part !== '')
  return `…/${parts.length > 1 ? (parts.at(-1) ?? '') : ''}`
}

export type Sanitize = (text: string) => string

/** Also cuts to the contract's text limit. */
export function createSanitizer(directories: readonly KnownDirectory[]): Sanitize {
  // Longest first, so that a directory inside another one keeps its own label.
  const known = [...directories]
    .sort((first, second) => second.path.length - first.path.length)
    .map(({ path, label }) => ({ pattern: directoryPattern(path), label }))
  return (text) => {
    let result = bounded(text).replace(FILE_LINK, '$1')
    for (const { pattern, label } of known) {
      result = result.replace(pattern, (_match, rest: string) => {
        return `${label}${rest.replace(/\\+/g, '/')}`
      })
    }
    return result
      .replace(FILE_URI, '…')
      .replace(QUOTED_PATH, (_match, quote: string, path: string) => {
        return `${quote}${shortened(path)}${quote}`
      })
      .replace(BARE_PATH, shortened)
      .slice(0, LANGUAGE_LIMITS.textChars)
  }
}
