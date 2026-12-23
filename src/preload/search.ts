/** `window.planeto.search`. */
import {
  SEARCH_EVENT,
  SEARCH_INVOKE,
  type PlanetoSearchApi,
  type SearchDoneEvent,
  type SearchResultsEvent,
} from '@shared/search'
import { invoke, subscribe } from './bridge'

const isObject = (value: unknown): value is object => typeof value === 'object' && value !== null

function isSearchEvent(value: unknown): value is { workspaceId: string; searchId: number } {
  return (
    isObject(value) &&
    'workspaceId' in value &&
    typeof value.workspaceId === 'string' &&
    'searchId' in value &&
    Number.isSafeInteger(value.searchId)
  )
}

function isPosition(value: unknown): boolean {
  return (
    isObject(value) &&
    'line' in value &&
    Number.isSafeInteger(value.line) &&
    'column' in value &&
    Number.isSafeInteger(value.column)
  )
}

function isMatch(value: unknown): boolean {
  if (!isObject(value) || !('range' in value) || !isObject(value.range)) return false
  return (
    'start' in value.range &&
    isPosition(value.range.start) &&
    'end' in value.range &&
    isPosition(value.range.end) &&
    'preview' in value &&
    typeof value.preview === 'string' &&
    'previewStart' in value &&
    Number.isSafeInteger(value.previewStart) &&
    'previewEnd' in value &&
    Number.isSafeInteger(value.previewEnd)
  )
}

function isFileResult(value: unknown): boolean {
  return (
    isObject(value) &&
    'path' in value &&
    typeof value.path === 'string' &&
    'version' in value &&
    typeof value.version === 'string' &&
    'matches' in value &&
    Array.isArray(value.matches) &&
    value.matches.every(isMatch) &&
    'isTruncated' in value &&
    typeof value.isTruncated === 'boolean'
  )
}

function isResultsEvent(value: unknown): value is SearchResultsEvent {
  return (
    isSearchEvent(value) &&
    'files' in value &&
    Array.isArray(value.files) &&
    value.files.every(isFileResult)
  )
}

const OUTCOMES: readonly unknown[] = ['completed', 'limit', 'cancelled', 'failed']

function isDoneEvent(value: unknown): value is SearchDoneEvent {
  return (
    isSearchEvent(value) &&
    'outcome' in value &&
    OUTCOMES.includes(value.outcome) &&
    'searchedFiles' in value &&
    Number.isSafeInteger(value.searchedFiles) &&
    'skippedFiles' in value &&
    Number.isSafeInteger(value.skippedFiles) &&
    'message' in value &&
    (value.message === null || typeof value.message === 'string')
  )
}

export const searchApi: PlanetoSearchApi | undefined = {
  start: (workspaceId, searchId, query) =>
    invoke(SEARCH_INVOKE.start, workspaceId, searchId, query),
  cancel: (workspaceId, searchId) => invoke(SEARCH_INVOKE.cancel, workspaceId, searchId),
  listFiles: (workspaceId) => invoke(SEARCH_INVOKE.listFiles, workspaceId),
  onResults: (listener) => subscribe(SEARCH_EVENT.results, isResultsEvent, listener),
  onDone: (listener) => subscribe(SEARCH_EVENT.done, isDoneEvent, listener),
}
