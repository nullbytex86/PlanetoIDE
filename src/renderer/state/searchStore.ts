/**
 * Search and replace in an open folder. Memory only; the demo project does not use this store.
 *
 * Main searches the files on disk and reports by `searchId`; events of any other search or folder
 * are dropped. Replacing writes through `workspace.writeFile` with the version that was searched, so
 * a file that changed since then is skipped, never overwritten.
 */
import {
  SEARCH_LIMITS,
  type SearchDoneEvent,
  type SearchFileResult,
  type SearchMatch,
  type SearchOutcome,
  type SearchResultsEvent,
} from '@shared/search'
import type { OperationResult, WorkspacePath } from '@shared/types'
import { create } from 'zustand'
import { planeto } from '../services/planeto'
import { useWorkspaceStore } from './workspaceStore'
import { tr } from '../i18n/tr'

export const SEARCH_DEBOUNCE = 250

export interface SearchInput {
  readonly pattern: string
  readonly isRegex: boolean
  readonly isCaseSensitive: boolean
  readonly isWholeWord: boolean
  /** Globs separated by commas. */
  readonly include: string
  readonly exclude: string
}

/** `waiting`: the query changed and the debounce is running. */
export type SearchPhase = 'idle' | 'waiting' | 'searching' | 'done'

export interface SkippedFile {
  readonly path: WorkspacePath
  readonly reason: string
}

export interface ReplaceSummary {
  readonly replacedFiles: number
  readonly replacedMatches: number
  readonly skipped: readonly SkippedFile[]
}

export interface SearchState {
  readonly input: SearchInput
  readonly replacement: string
  readonly phase: SearchPhase
  /** The search the results belong to. */
  readonly searchId: number
  readonly files: readonly SearchFileResult[]
  /** `null` until the search has ended. */
  readonly outcome: SearchOutcome | null
  readonly searchedFiles: number
  readonly skippedFiles: number
  /** Why the search could not start or failed. */
  readonly error: string | null
  readonly isReplacing: boolean
  readonly summary: ReplaceSummary | null
}

export interface SearchStore extends SearchState {
  /** Searches again after a pause in typing. */
  setInput(patch: Partial<SearchInput>): void
  setReplacement(replacement: string): void
  /** Searches at once. */
  run(): Promise<void>
  /** Stops the running or waiting search; results found so far stay. */
  cancel(): void
  /** Writes to disk: ask the user first. `searchId` is the search the user confirmed. */
  replaceAll(searchId: number, replacement: string): Promise<void>
}

export interface ReplacePlan {
  readonly files: readonly SearchFileResult[]
  readonly matchCount: number
  /** Left out: not every match of the file is known. */
  readonly truncated: readonly WorkspacePath[]
  /** Left out: the open document has unsaved changes. */
  readonly unsaved: readonly WorkspacePath[]
}

const UNSAVED = tr('has unsaved changes')
const CHANGED = tr('changed since the search')
const TRUNCATED = tr('has too many matches to replace them all')

/** Windows paths ignore case. */
export const isListed = (paths: readonly WorkspacePath[], path: WorkspacePath): boolean => {
  const wanted = path.toLowerCase()
  return paths.some((entry) => entry.toLowerCase() === wanted)
}

export function planReplace(
  files: readonly SearchFileResult[],
  dirtyPaths: readonly WorkspacePath[],
): ReplacePlan {
  const eligible: SearchFileResult[] = []
  const truncated: WorkspacePath[] = []
  const unsaved: WorkspacePath[] = []
  for (const file of files) {
    if (isListed(dirtyPaths, file.path)) unsaved.push(file.path)
    else if (file.isTruncated) truncated.push(file.path)
    else eligible.push(file)
  }
  const matchCount = eligible.reduce((total, file) => total + file.matches.length, 0)
  return { files: eligible, matchCount, truncated, unsaved }
}

/**
 * Replaces every range with `replacement`, taken literally. `content` uses LF. `null` when a range
 * does not fit the content or overlaps another.
 */
export function replaceRanges(
  content: string,
  matches: readonly Pick<SearchMatch, 'range'>[],
  replacement: string,
): string | null {
  const lineStarts = [0]
  for (let index = content.indexOf('\n'); index >= 0; index = content.indexOf('\n', index + 1)) {
    lineStarts.push(index + 1)
  }
  const offset = (line: number, column: number): number | null => {
    const start = lineStarts[line - 1]
    if (start === undefined || column < 1) return null
    const end = (lineStarts[line] ?? content.length + 1) - 1
    const position = start + column - 1
    return position <= end ? position : null
  }

  const spans: { start: number; end: number }[] = []
  for (const { range } of matches) {
    const start = offset(range.start.line, range.start.column)
    const end = offset(range.end.line, range.end.column)
    if (start === null || end === null || end < start) return null
    spans.push({ start, end })
  }
  spans.sort((a, b) => a.start - b.start)

  let result = ''
  let copied = 0
  for (const { start, end } of spans) {
    if (start < copied) return null
    result += content.slice(copied, start) + replacement
    copied = end
  }
  return result + content.slice(copied)
}

const parseGlobs = (value: string): string[] =>
  value
    .split(',')
    .map((glob) => glob.trim())
    .filter((glob) => glob !== '')

const NO_RESULTS = {
  files: [],
  outcome: null,
  searchedFiles: 0,
  skippedFiles: 0,
  error: null,
} as const satisfies Partial<SearchState>

const INITIAL: SearchState = {
  input: {
    pattern: '',
    isRegex: false,
    isCaseSensitive: false,
    isWholeWord: false,
    include: '',
    exclude: '',
  },
  replacement: '',
  phase: 'idle',
  searchId: 0,
  isReplacing: false,
  summary: null,
  ...NO_RESULTS,
}

let lastSearchId = 0
let timer: ReturnType<typeof setTimeout> | undefined

const liveProjectId = (): string | null => {
  const project = useWorkspaceStore.getState().project
  return project?.source === 'live' ? project.id : null
}

async function call<T>(operation: () => Promise<OperationResult<T>>): Promise<OperationResult<T>> {
  try {
    return await operation()
  } catch {
    return {
      ok: false,
      error: { code: 'INTERNAL', message: tr('The desktop app did not respond.') },
    }
  }
}

const dirtyPaths = (): WorkspacePath[] =>
  useWorkspaceStore
    .getState()
    .openDocuments.filter((document) => document.isDirty)
    .map((document) => document.path)

export const useSearchStore = create<SearchStore>()((set, get) => {
  /** Tells main to stop; "no longer running" needs no answer. */
  const stopRunning = (): void => {
    const { phase, searchId } = get()
    const workspaceId = liveProjectId()
    const search = planeto.search
    if (phase === 'searching' && workspaceId !== null && search) {
      void call(() => search.cancel(workspaceId, searchId))
    }
  }

  const start = async (): Promise<void> => {
    clearTimeout(timer)
    const { input } = get()
    const workspaceId = liveProjectId()
    const search = planeto.search
    if (workspaceId === null || !search || input.pattern === '') {
      stopRunning()
      set({ phase: 'idle', ...NO_RESULTS })
      return
    }
    const include = parseGlobs(input.include)
    const exclude = parseGlobs(input.exclude)
    const tooLong = [include, exclude].some(
      (globs) =>
        globs.length > SEARCH_LIMITS.globs ||
        globs.some((glob) => glob.length > SEARCH_LIMITS.globChars),
    )
    if (tooLong) {
      stopRunning()
      set({
        phase: 'idle',
        ...NO_RESULTS,
        error: tr(
          'Use at most {0} file patterns of {1} characters each.',
          SEARCH_LIMITS.globs,
          SEARCH_LIMITS.globChars,
        ),
      })
      return
    }

    const previous = get().phase === 'searching' ? get().searchId : null
    const searchId = ++lastSearchId
    set({ phase: 'searching', searchId, ...NO_RESULTS })
    const result = await call(() =>
      search.start(workspaceId, searchId, {
        pattern: input.pattern,
        isRegex: input.isRegex,
        isCaseSensitive: input.isCaseSensitive,
        isWholeWord: input.isWholeWord,
        include,
        exclude,
      }),
    )
    if (result.ok) return
    // A rejected start leaves the search it should have replaced running.
    if (previous !== null) void call(() => search.cancel(workspaceId, previous))
    if (get().searchId !== searchId || liveProjectId() !== workspaceId) return
    set({ phase: 'done', outcome: 'failed', error: result.error.message })
  }

  return {
    ...INITIAL,

    setInput: (patch) => {
      if (get().isReplacing) return
      const input = { ...get().input, ...patch }
      clearTimeout(timer)
      stopRunning()
      if (input.pattern === '') {
        set({ input, phase: 'idle', summary: null, ...NO_RESULTS })
        return
      }
      set({ input, phase: 'waiting', summary: null, error: null })
      timer = setTimeout(() => void start(), SEARCH_DEBOUNCE)
    },

    setReplacement: (replacement) => set({ replacement }),

    run: () => {
      if (get().isReplacing) return Promise.resolve()
      set({ summary: null })
      return start()
    },

    cancel: () => {
      const { phase } = get()
      if (phase === 'waiting') {
        clearTimeout(timer)
        set({ phase: 'idle', ...NO_RESULTS })
      } else if (phase === 'searching') {
        stopRunning()
        set({ phase: 'done', outcome: 'cancelled' })
      }
    },

    replaceAll: async (searchId, replacement) => {
      const state = get()
      const workspaceId = liveProjectId()
      if (
        workspaceId === null ||
        state.isReplacing ||
        state.searchId !== searchId ||
        state.phase !== 'done' ||
        state.outcome !== 'completed'
      ) {
        return
      }
      const plan = planReplace(state.files, dirtyPaths())
      const skipped: SkippedFile[] = [
        ...plan.unsaved.map((path) => ({ path, reason: UNSAVED })),
        ...plan.truncated.map((path) => ({ path, reason: TRUNCATED })),
      ]
      let replacedFiles = 0
      let replacedMatches = 0
      let touchedOpenFile = false
      set({ isReplacing: true, summary: null })

      /** Why the file was left alone; `null` when it was written. */
      const replaceIn = async (file: SearchFileResult): Promise<string | null> => {
        const read = await call(() => planeto.workspace.readFile(workspaceId, file.path))
        if (!read.ok) return read.error.message
        const { content, version, eol, hasBom, hasMixedEol, isReadOnly } = read.value
        if (version !== file.version) return CHANGED
        if (isReadOnly) return tr('is read-only')
        // Writing would also rewrite the line endings of lines that did not match.
        if (hasMixedEol) return tr('has mixed line endings')
        const next = replaceRanges(content, file.matches, replacement)
        if (next === null) return CHANGED
        // Asked again after the read: the user may have typed meanwhile.
        if (isListed(dirtyPaths(), file.path)) return UNSAVED
        if (liveProjectId() !== workspaceId) return tr('folder was closed')
        const written = await call(() =>
          planeto.workspace.writeFile(workspaceId, {
            path: file.path,
            content: next,
            eol,
            hasBom,
            expectedVersion: file.version,
          }),
        )
        if (!written.ok) return written.error.message
        return written.value.status === 'conflict' ? CHANGED : null
      }

      for (const file of plan.files) {
        const reason = await replaceIn(file)
        if (liveProjectId() !== workspaceId) return
        if (reason !== null) {
          skipped.push({ path: file.path, reason })
          continue
        }
        replacedFiles += 1
        replacedMatches += file.matches.length
        const open = useWorkspaceStore.getState().openDocuments.map((document) => document.path)
        touchedOpenFile ||= isListed(open, file.path)
      }

      // Open documents show the new text without waiting for the disk watcher.
      if (touchedOpenFile) void useWorkspaceStore.getState().refresh()
      set({ isReplacing: false, summary: { replacedFiles, replacedMatches, skipped } })
      // The old matches no longer describe the files.
      await start()
    },
  }
})

const isCurrent = (event: { workspaceId: string; searchId: number }): boolean => {
  const { phase, searchId } = useSearchStore.getState()
  return (
    phase === 'searching' && event.searchId === searchId && event.workspaceId === liveProjectId()
  )
}

planeto.search?.onResults((event: SearchResultsEvent) => {
  if (!isCurrent(event)) return
  useSearchStore.setState((state) => ({ files: [...state.files, ...event.files] }))
})

planeto.search?.onDone((event: SearchDoneEvent) => {
  if (!isCurrent(event)) return
  const { outcome, searchedFiles, skippedFiles, message } = event
  useSearchStore.setState({ phase: 'done', outcome, searchedFiles, skippedFiles, error: message })
})

// Results and the query belong to one folder.
useWorkspaceStore.subscribe((state, previous) => {
  if (state.project?.id === previous.project?.id) return
  clearTimeout(timer)
  useSearchStore.setState(INITIAL)
})
