/**
 * Globs of a search query (`*`, `?`, `**`) on workspace paths. Matched without regular expressions,
 * in polynomial time. Case-insensitive, like Windows file names. Pure module.
 */

const ANY_DEPTH = '**' as const

/** One name against one pattern segment; backtracks only to the last `*`. */
function matchesName(pattern: readonly string[], name: readonly string[]): boolean {
  let p = 0
  let n = 0
  let star = -1
  let resume = 0
  while (n < name.length) {
    if (pattern[p] === '*') {
      star = p
      resume = n
      p += 1
    } else if (p < pattern.length && (pattern[p] === '?' || pattern[p] === name[n])) {
      p += 1
      n += 1
    } else if (star >= 0) {
      p = star + 1
      resume += 1
      n = resume
    } else {
      return false
    }
  }
  while (pattern[p] === '*') p += 1
  return p === pattern.length
}

type Segment = typeof ANY_DEPTH | readonly string[]

/** `true` when the pattern matches the path or one of its parent folders. */
function matchesPrefix(
  pattern: readonly Segment[],
  names: readonly (readonly string[])[],
): boolean {
  // Positions in `pattern` that can be reached with the names consumed so far.
  let reached = new Set<number>()
  const reach = (positions: Set<number>, position: number): void => {
    let next = position
    positions.add(next)
    while (pattern[next] === ANY_DEPTH) {
      next += 1
      positions.add(next)
    }
  }
  reach(reached, 0)

  for (const name of names) {
    const following = new Set<number>()
    for (const position of reached) {
      const segment = pattern[position]
      if (segment === undefined) continue
      if (segment === ANY_DEPTH) reach(following, position)
      else if (matchesName(segment, name)) reach(following, position + 1)
    }
    if (following.has(pattern.length)) return true
    if (following.size === 0) return false
    reached = following
  }
  return false
}

const characters = (text: string): string[] => Array.from(text.toLowerCase())

export type PathMatcher = (path: string) => boolean

/** `null` for a glob that names nothing, such as `''` or `/`. */
function compileGlob(glob: string): PathMatcher | null {
  let text = glob.trim().replaceAll('\\', '/')
  while (text.startsWith('./')) text = text.slice(2)
  const isAnchored = text.replace(/\/+$/, '').includes('/')
  const parts = text.split('/').filter((part) => part !== '')
  if (parts.length === 0) return null
  const segments = parts.map((part): Segment => (part === ANY_DEPTH ? ANY_DEPTH : characters(part)))

  // Without `/`: a file or folder name at any depth.
  const pattern = isAnchored ? segments : [ANY_DEPTH, ...segments]
  return (path) => matchesPrefix(pattern, path.split('/').map(characters))
}

/**
 * Matches a workspace path when any of the globs covers it. `null` when there is no usable glob.
 */
export function compileGlobs(globs: readonly string[]): PathMatcher | null {
  const matchers = globs.map(compileGlob).filter((matcher) => matcher !== null)
  if (matchers.length === 0) return null
  return (path) => matchers.some((matches) => matches(path))
}
