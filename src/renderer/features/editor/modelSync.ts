/** Pure decisions of the Monaco model registry, kept apart so that they run without Monaco. */
import type { EditorDocument, WorkspacePath } from '@shared/types'

/** Two projects can hold the same path, so the path alone does not identify a model. */
export const modelKey = (projectId: string, path: WorkspacePath): string =>
  JSON.stringify([projectId, path])

export type SyncAction =
  /** Closed, renamed or belonging to another project. */
  | 'dispose'
  /** Nothing about the document changed. */
  | 'skip'
  /** Only remember the new document object: the model already has its content. */
  | 'adopt'
  /** The content was changed outside this model and has to be written into it. */
  | 'apply'

export function syncAction(
  tracked: EditorDocument,
  next: EditorDocument | undefined,
  isReporting: boolean,
): SyncAction {
  if (!next) return 'dispose'
  if (next === tracked) return 'skip'
  if (isReporting || next.content === tracked.content) return 'adopt'
  return 'apply'
}

export interface TextReplacement {
  /** Offsets into the previous text; `end` is exclusive. */
  readonly start: number
  readonly end: number
  readonly text: string
}

const isHighSurrogate = (code: number) => code >= 0xd800 && code <= 0xdbff
const isLowSurrogate = (code: number) => code >= 0xdc00 && code <= 0xdfff

/** The smallest single replacement, so that the cursor and scroll position stay put. */
export function textReplacement(previous: string, next: string): TextReplacement | null {
  if (previous === next) return null
  const shortest = Math.min(previous.length, next.length)
  let start = 0
  while (start < shortest && previous.charCodeAt(start) === next.charCodeAt(start)) start += 1
  if (start > 0 && isHighSurrogate(previous.charCodeAt(start - 1))) start -= 1

  let suffix = 0
  while (
    suffix < shortest - start &&
    previous.charCodeAt(previous.length - 1 - suffix) === next.charCodeAt(next.length - 1 - suffix)
  ) {
    suffix += 1
  }
  if (suffix > 0 && isLowSurrogate(previous.charCodeAt(previous.length - suffix))) suffix -= 1

  return { start, end: previous.length - suffix, text: next.slice(start, next.length - suffix) }
}
