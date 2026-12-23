/**
 * Project search contract v1.3 (UPDATE 1). FROZEN: change only through a CONTRACT CHANGE REQUEST.
 *
 * Main searches the files on disk in a worker. Unsaved edits are not searched. Replacing has no
 * channel of its own: it goes through `workspace.writeFile` with the `version` reported here.
 */
import type { FileVersion, OperationResult, TextRange, Unsubscribe, WorkspacePath } from './types'

export const SEARCH_LIMITS = {
  /** UTF-16 units. */
  patternChars: 1000,
  globs: 20,
  globChars: 200,
  /** Matches of one search; reaching it ends the search with `limit`. */
  matches: 5000,
  matchesPerFile: 500,
  /** Files looked at in one search. */
  files: 50_000,
  /** Larger files are skipped and counted. */
  fileBytes: 2 * 1024 * 1024,
  /** UTF-16 units of `SearchMatch.preview`. */
  previewChars: 240,
  /** Files in one `search:results` event. */
  filesPerEvent: 50,
  /** Whole search; also bounds a pathological regular expression. */
  timeoutMs: 30_000,
} as const

/** Most files returned by `listFiles`. */
export const MAX_LISTED_FILES = 20_000

/** Folder names skipped at any depth, whatever the query says. Compared case-insensitively. */
export const SEARCH_IGNORED_DIRECTORIES = [
  '.git',
  'node_modules',
  'dist',
  'build',
  'coverage',
  'out',
] as const

export interface SearchQuery {
  /** Not empty. */
  readonly pattern: string
  /** JavaScript regular expression, matched line by line. */
  readonly isRegex: boolean
  readonly isCaseSensitive: boolean
  readonly isWholeWord: boolean
  /**
   * Globs on workspace paths with `*`, `?` and `**`. Without `/` a glob matches a file or folder
   * name at any depth; a matched folder covers its contents. Empty `include`: everything.
   */
  readonly include: readonly string[]
  readonly exclude: readonly string[]
}

export interface SearchMatch {
  /** In the text as the editor shows it: LF, no BOM. Always within one line. */
  readonly range: TextRange
  /** Part of the line around the match. */
  readonly preview: string
  /** Match inside `preview`, UTF-16 offsets, `end` exclusive; cut when the preview is. */
  readonly previewStart: number
  readonly previewEnd: number
}

export interface SearchFileResult {
  readonly path: WorkspacePath
  readonly version: FileVersion
  readonly matches: readonly SearchMatch[]
  /** Over `SEARCH_LIMITS.matchesPerFile`; do not offer "replace all" for this file. */
  readonly isTruncated: boolean
}

export interface SearchResultsEvent {
  readonly workspaceId: string
  readonly searchId: number
  /** New files only: a file is reported once per search. */
  readonly files: readonly SearchFileResult[]
}

/** `limit`: more matches or files exist. `failed` also covers the timeout. */
export type SearchOutcome = 'completed' | 'limit' | 'cancelled' | 'failed'

/** Exactly one per started search, after all its results. */
export interface SearchDoneEvent {
  readonly workspaceId: string
  readonly searchId: number
  readonly outcome: SearchOutcome
  readonly searchedFiles: number
  /** Too large, unreadable or not UTF-8 text. */
  readonly skippedFiles: number
  /** UI text; `null` unless `failed`. */
  readonly message: string | null
}

export interface FileList {
  readonly paths: readonly WorkspacePath[]
  /** More than `MAX_LISTED_FILES` exist. */
  readonly isTruncated: boolean
}

export interface PlanetoSearchApi {
  /**
   * `searchId` is chosen by the caller and must be higher than every earlier one of this
   * workspace, so events can be matched before the call resolves. Cancels the running search.
   * An invalid regular expression is `INVALID_ARGUMENT` and starts nothing.
   */
  start(workspaceId: string, searchId: number, query: SearchQuery): Promise<OperationResult>
  /** `NOT_FOUND` when that search is no longer running. */
  cancel(workspaceId: string, searchId: number): Promise<OperationResult>
  /** Files by name for Go to File. The same exclusions as `start`; links are not followed. */
  listFiles(workspaceId: string): Promise<OperationResult<FileList>>
  onResults(listener: (event: SearchResultsEvent) => void): Unsubscribe
  onDone(listener: (event: SearchDoneEvent) => void): Unsubscribe
}

export const SEARCH_INVOKE = {
  start: 'search:start',
  cancel: 'search:cancel',
  listFiles: 'search:list-files',
} as const

export const SEARCH_EVENT = {
  results: 'search:results',
  done: 'search:done',
} as const

export interface SearchInvokeMap {
  [SEARCH_INVOKE.start]: {
    args: [workspaceId: string, searchId: number, query: SearchQuery]
    result: OperationResult
  }
  [SEARCH_INVOKE.cancel]: {
    args: [workspaceId: string, searchId: number]
    result: OperationResult
  }
  [SEARCH_INVOKE.listFiles]: {
    args: [workspaceId: string]
    result: OperationResult<FileList>
  }
}

export interface SearchEventMap {
  [SEARCH_EVENT.results]: { args: [event: SearchResultsEvent] }
  [SEARCH_EVENT.done]: { args: [event: SearchDoneEvent] }
}

export const SEARCH_INVOKE_ALLOWLIST: readonly (keyof SearchInvokeMap)[] = [
  SEARCH_INVOKE.start,
  SEARCH_INVOKE.cancel,
  SEARCH_INVOKE.listFiles,
]

export const SEARCH_EVENT_ALLOWLIST: readonly (keyof SearchEventMap)[] = [
  SEARCH_EVENT.results,
  SEARCH_EVENT.done,
]
