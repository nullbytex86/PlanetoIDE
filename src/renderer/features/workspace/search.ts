/** Plain-text search over documents held in memory. */
import type { EditorDocument, TextRange, WorkspacePath } from '@shared/types'

export interface SearchMatch {
  /** In the document. */
  readonly range: TextRange
  /** The matching line, shortened around the match. */
  readonly before: string
  readonly text: string
  readonly after: string
}

export interface FileMatches {
  readonly path: WorkspacePath
  readonly name: string
  readonly matches: readonly SearchMatch[]
}

export interface SearchResults {
  readonly files: readonly FileMatches[]
  readonly total: number
  /** `true` when there are more matches than `limit`. */
  readonly truncated: boolean
}

const CONTEXT_BEFORE = 16
const CONTEXT_AFTER = 80

export function searchDocuments(
  documents: readonly Pick<EditorDocument, 'path' | 'name' | 'content'>[],
  query: string,
  matchCase: boolean,
  limit = 200,
): SearchResults {
  const fold = (value: string) => (matchCase ? value : value.toLowerCase())
  const needle = fold(query)
  const files: FileMatches[] = []
  let total = 0

  if (needle === '') return { files, total, truncated: false }

  for (const { path, name, content } of documents) {
    const matches: SearchMatch[] = []
    for (const [index, line] of content.split('\n').entries()) {
      const haystack = fold(line)
      let start = haystack.indexOf(needle)
      while (start >= 0) {
        if (total === limit) {
          if (matches.length) files.push({ path, name, matches })
          return { files, total, truncated: true }
        }
        const end = start + needle.length
        const head = line.slice(0, start).trimStart()
        matches.push({
          range: {
            start: { line: index + 1, column: start + 1 },
            end: { line: index + 1, column: end + 1 },
          },
          before: head.length > CONTEXT_BEFORE ? `...${head.slice(-CONTEXT_BEFORE)}` : head,
          text: line.slice(start, end),
          after: line.slice(end, end + CONTEXT_AFTER),
        })
        total += 1
        start = haystack.indexOf(needle, end)
      }
    }
    if (matches.length) files.push({ path, name, matches })
  }

  return { files, total, truncated: false }
}
