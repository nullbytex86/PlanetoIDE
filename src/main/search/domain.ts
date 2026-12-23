/**
 * Requests, events and lifecycle of the search domain. Pure module (no electron): the worker is
 * injected. Main alone ends a search and never waits for the worker, which may be stuck in a
 * regular expression.
 */
import {
  SEARCH_EVENT,
  SEARCH_INVOKE,
  SEARCH_INVOKE_ALLOWLIST,
  SEARCH_LIMITS,
  type FileList,
  type SearchEventMap,
  type SearchInvokeMap,
  type SearchOutcome,
  type SearchQuery,
} from '@shared/search'
import type { OperationResult } from '@shared/types'
import { failure, success } from '../core/ipc-guard'
import type { ToolContext, ToolDomain } from '../core/tool-domain'
import type { GuardContext } from '../workspace/path-guard'
import { hasExactKeys } from '../workspace/session'
import { compileExpression } from './matcher'
import type { ListJob, SearchJob, SearchMessage } from './run'
import { localize } from '../core/localize'

/**
 * Starts a worker and returns how to terminate it. `onStopped` reports that it failed or exited;
 * after `done` or a termination that is ignored.
 */
export type StartSearchWorker = (
  job: SearchJob,
  onMessage: (message: SearchMessage) => void,
  onStopped: () => void,
) => () => void

/** Like `StartSearchWorker`, for the one message of a listing. */
export type StartFileListing = (
  job: ListJob,
  onList: (list: FileList) => void,
  onStopped: () => void,
) => () => void

const stale = () => failure('STALE_WORKSPACE', 'This folder is no longer open.')

const isId = (value: unknown): value is string =>
  typeof value === 'string' && value.length >= 1 && value.length <= 64

const isSearchId = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

const isGlobList = (value: unknown): value is string[] =>
  Array.isArray(value) &&
  value.length <= SEARCH_LIMITS.globs &&
  value.every((glob) => typeof glob === 'string' && glob.length <= SEARCH_LIMITS.globChars)

const QUERY_KEYS = [
  'pattern',
  'isRegex',
  'isCaseSensitive',
  'isWholeWord',
  'include',
  'exclude',
] as const

function isSearchQuery(value: unknown): value is SearchQuery {
  if (!hasExactKeys(value, QUERY_KEYS)) return false
  const { pattern, isRegex, isCaseSensitive, isWholeWord, include, exclude } = value
  return (
    typeof pattern === 'string' &&
    pattern.length >= 1 &&
    pattern.length <= SEARCH_LIMITS.patternChars &&
    typeof isRegex === 'boolean' &&
    typeof isCaseSensitive === 'boolean' &&
    typeof isWholeWord === 'boolean' &&
    isGlobList(include) &&
    isGlobList(exclude)
  )
}

interface RunningSearch {
  readonly workspaceId: string
  readonly searchId: number
  searchedFiles: number
  skippedFiles: number
  timer?: NodeJS.Timeout
  stop?: () => void
}

interface RunningListing {
  readonly workspaceId: string
  readonly result: Promise<OperationResult<FileList>>
  readonly end: (result: OperationResult<FileList>) => void
}

export function createSearchController(
  context: ToolContext<SearchEventMap>,
  startWorker: StartSearchWorker,
  startListing: StartFileListing,
): ToolDomain<SearchInvokeMap> {
  let running: RunningSearch | null = null
  let listing: RunningListing | null = null
  /** The highest accepted `searchId` of the open workspace. */
  let latest: { readonly workspaceId: string; readonly searchId: number } | null = null

  /** Sends the one `done` event of `search`, unless it has already ended. */
  const end = (search: RunningSearch, outcome: SearchOutcome, message: string | null = null) => {
    if (running !== search) return
    running = null
    clearTimeout(search.timer)
    search.stop?.()
    const { workspaceId, searchId, searchedFiles, skippedFiles } = search
    context.emit(SEARCH_EVENT.done, {
      workspaceId,
      searchId,
      outcome,
      searchedFiles,
      skippedFiles,
      message,
    })
  }

  const fail = (search: RunningSearch): void =>
    end(search, 'failed', localize('The search could not be completed.'))

  const receive = (search: RunningSearch, message: SearchMessage): void => {
    // A terminated worker may still have messages on the way.
    if (running !== search) return
    search.searchedFiles = message.searchedFiles
    search.skippedFiles = message.skippedFiles
    if (message.type === 'results') {
      const { workspaceId, searchId } = search
      context.emit(SEARCH_EVENT.results, { workspaceId, searchId, files: message.files })
    } else if (message.type === 'done') {
      end(search, message.outcome)
    }
  }

  /** One listing at a time; asking again while it runs gets the same answer. */
  const list = (workspaceId: string, guard: GuardContext): Promise<OperationResult<FileList>> => {
    if (listing?.workspaceId === workspaceId) return listing.result
    listing?.end(stale())

    let stop: (() => void) | undefined
    let resolve: (result: OperationResult<FileList>) => void = () => undefined
    const result = new Promise<OperationResult<FileList>>((done) => (resolve = done))
    const current: RunningListing = {
      workspaceId,
      result,
      end: (outcome) => {
        if (listing !== current) return
        listing = null
        clearTimeout(timer)
        stop?.()
        resolve(outcome)
      },
    }
    listing = current
    const timer = setTimeout(
      () => current.end(failure('IO_ERROR', 'Listing the files took too long.')),
      SEARCH_LIMITS.timeoutMs,
    )
    try {
      stop = startListing(
        { guard },
        // The folder may have been closed while the worker was walking it.
        (files) =>
          current.end(context.getWorkspace(workspaceId) === null ? stale() : success(files)),
        () => current.end(failure('IO_ERROR', 'The files could not be listed.')),
      )
    } catch (error) {
      listing = null
      clearTimeout(timer)
      throw error
    }
    return result
  }

  return {
    allowlist: SEARCH_INVOKE_ALLOWLIST,
    validators: {
      [SEARCH_INVOKE.start]: (args): args is SearchInvokeMap['search:start']['args'] =>
        args.length === 3 && isId(args[0]) && isSearchId(args[1]) && isSearchQuery(args[2]),
      [SEARCH_INVOKE.cancel]: (args): args is SearchInvokeMap['search:cancel']['args'] =>
        args.length === 2 && isId(args[0]) && isSearchId(args[1]),
      [SEARCH_INVOKE.listFiles]: (args): args is SearchInvokeMap['search:list-files']['args'] =>
        args.length === 1 && isId(args[0]),
    },
    handlers: {
      [SEARCH_INVOKE.start]: (workspaceId, searchId, query) => {
        const workspace = context.getWorkspace(workspaceId)
        if (workspace === null) {
          return failure('STALE_WORKSPACE', 'This folder is no longer open.')
        }
        if (latest?.workspaceId === workspaceId && searchId <= latest.searchId) {
          return failure('INVALID_ARGUMENT', 'The search is out of date.')
        }
        if (compileExpression(query) === null) {
          return failure('INVALID_ARGUMENT', 'The regular expression is not valid.')
        }
        latest = { workspaceId, searchId }
        if (running !== null) end(running, 'cancelled')

        const search: RunningSearch = { workspaceId, searchId, searchedFiles: 0, skippedFiles: 0 }
        running = search
        try {
          search.stop = startWorker(
            { guard: workspace.guard, query },
            (message) => receive(search, message),
            () => fail(search),
          )
        } catch (error) {
          running = null
          throw error
        }
        search.timer = setTimeout(
          () => end(search, 'failed', localize('The search took too long and was stopped.')),
          SEARCH_LIMITS.timeoutMs,
        )
        return success()
      },
      [SEARCH_INVOKE.cancel]: (workspaceId, searchId) => {
        if (context.getWorkspace(workspaceId) === null) {
          return failure('STALE_WORKSPACE', 'This folder is no longer open.')
        }
        if (running?.workspaceId !== workspaceId || running.searchId !== searchId) {
          return failure('NOT_FOUND', 'That search is no longer running.')
        }
        end(running, 'cancelled')
        return success()
      },
      [SEARCH_INVOKE.listFiles]: (workspaceId) => {
        const workspace = context.getWorkspace(workspaceId)
        return workspace === null ? stale() : list(workspaceId, workspace.guard)
      },
    },
    onWorkspaceClosed: (workspaceId) => {
      // A reloaded renderer gets the same workspace again and counts from the start.
      if (latest?.workspaceId === workspaceId) latest = null
      if (running?.workspaceId === workspaceId) end(running, 'cancelled')
      if (listing?.workspaceId === workspaceId) listing.end(stale())
    },
  }
}
