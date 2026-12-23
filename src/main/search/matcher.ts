/** Matching the text of one file, line by line. Pure module. */
import { SEARCH_LIMITS, type SearchMatch, type SearchQuery } from '@shared/search'

const SYNTAX_CHARACTER = /[$()*+./?[\\\]^{|}]/g
const WORD = String.raw`[\p{L}\p{N}_]`

/** Context kept before the match when a line has to be cut. */
const PREVIEW_LEAD = 60

/** `null` when the pattern is not a valid regular expression. */
export function compileExpression(query: SearchQuery): RegExp | null {
  const source = query.isRegex ? query.pattern : query.pattern.replace(SYNTAX_CHARACTER, '\\$&')
  const flags = query.isCaseSensitive ? 'gu' : 'giu'
  try {
    // The pattern alone first: wrapping must not make an invalid one such as `a)(b` valid.
    const expression = new RegExp(source, flags)
    return query.isWholeWord
      ? new RegExp(`(?<!${WORD})(?:${source})(?!${WORD})`, flags)
      : expression
  } catch {
    return null
  }
}

const isLowSurrogate = (unit: number): boolean => unit >= 0xdc00 && unit <= 0xdfff
const isHighSurrogate = (unit: number): boolean => unit >= 0xd800 && unit <= 0xdbff

function toMatch(line: string, lineNumber: number, start: number, end: number): SearchMatch {
  const length = SEARCH_LIMITS.previewChars
  let from = Math.max(0, Math.min(start - PREVIEW_LEAD, line.length - length))
  if (from > 0 && isLowSurrogate(line.charCodeAt(from))) from += 1
  let to = Math.min(line.length, from + length)
  if (to < line.length && isHighSurrogate(line.charCodeAt(to - 1))) to -= 1
  return {
    range: {
      start: { line: lineNumber, column: start + 1 },
      end: { line: lineNumber, column: end + 1 },
    },
    preview: line.slice(from, to),
    previewStart: start - from,
    previewEnd: Math.min(end, to) - from,
  }
}

export interface TextMatches {
  readonly matches: readonly SearchMatch[]
  /** More than `limit` matches exist. */
  readonly isTruncated: boolean
}

/**
 * `content` uses LF only. `expression` comes from `compileExpression`. Empty matches are skipped.
 */
export function findMatches(content: string, expression: RegExp, limit: number): TextMatches {
  const matches: SearchMatch[] = []
  const lines = content.split('\n')
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? ''
    expression.lastIndex = 0
    for (let found = expression.exec(line); found !== null; found = expression.exec(line)) {
      const start = found.index
      if (found[0] === '') {
        // By code point: with the `u` flag an index inside a surrogate pair is moved back.
        expression.lastIndex = start + ((line.codePointAt(start) ?? 0) > 0xffff ? 2 : 1)
        if (expression.lastIndex > line.length) break
        continue
      }
      if (matches.length >= limit) return { matches, isTruncated: true }
      matches.push(toMatch(line, index + 1, start, start + found[0].length))
    }
  }
  return { matches, isTruncated: false }
}
