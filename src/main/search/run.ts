/**
 * One search, from the first folder to the last match. Runs in the worker; a pure module, so it is
 * tested without one. Cancellation and the timeout are the caller's: it terminates the worker.
 */
import { lstat } from 'node:fs/promises'
import { join } from 'node:path'
import {
  MAX_LISTED_FILES,
  SEARCH_LIMITS,
  type FileList,
  type SearchFileResult,
  type SearchQuery,
} from '@shared/search'
import type { WorkspacePath } from '@shared/types'
import { readTextFile } from '../workspace/file-service'
import type { GuardContext } from '../workspace/path-guard'
import { compileGlobs } from './glob'
import { compileExpression, findMatches } from './matcher'
import { walkFiles } from './walk'

export interface SearchJob {
  readonly guard: GuardContext
  readonly query: SearchQuery
}

/** The files by name, for Go to File. */
export interface ListJob {
  readonly guard: GuardContext
}

interface SearchCounts {
  readonly searchedFiles: number
  readonly skippedFiles: number
}

export type SearchMessage = SearchCounts &
  (
    | { readonly type: 'progress' }
    | { readonly type: 'results'; readonly files: readonly SearchFileResult[] }
    | { readonly type: 'done'; readonly outcome: 'completed' | 'limit' }
  )

export interface RunLimits {
  readonly matches: number
  readonly matchesPerFile: number
  readonly files: number
}

/** Files read at the same time. */
const CONCURRENCY = 16
/** Results and counts are sent at least this often while files are being read. */
const FLUSH_MS = 100

/** The same text and version as `readFile` gives the editor; `null`: the file is skipped. */
async function readSearchable(context: GuardContext, path: WorkspacePath) {
  try {
    const stats = await lstat(join(context.root, ...path.split('/')))
    if (stats.size > SEARCH_LIMITS.fileBytes) return null
    const file = await readTextFile(context, path)
    return file.ok ? file.value : null
  } catch {
    return null
  }
}

async function* batched<T>(items: AsyncIterable<T>, size: number): AsyncGenerator<T[]> {
  let batch: T[] = []
  for await (const item of items) {
    batch.push(item)
    if (batch.length === size) {
      yield batch
      batch = []
    }
  }
  if (batch.length > 0) yield batch
}

/** What a search may look at, without reading any of it. */
export async function listWorkspaceFiles(
  guard: GuardContext,
  limit: number = MAX_LISTED_FILES,
): Promise<FileList> {
  const paths: WorkspacePath[] = []
  for await (const path of walkFiles(guard, { include: null, exclude: null })) {
    if (paths.length === limit) return { paths, isTruncated: true }
    paths.push(path)
  }
  return { paths, isTruncated: false }
}

export async function runSearch(
  { guard, query }: SearchJob,
  post: (message: SearchMessage) => void,
  limits: RunLimits = SEARCH_LIMITS,
): Promise<void> {
  const expression = compileExpression(query)
  if (expression === null) throw new Error('The regular expression is not valid.')
  const filters = { include: compileGlobs(query.include), exclude: compileGlobs(query.exclude) }

  let searchedFiles = 0
  let skippedFiles = 0
  let matchCount = 0
  let found: SearchFileResult[] = []
  let flushedAt = Date.now()
  const counts = () => ({ searchedFiles, skippedFiles })

  const flush = (): void => {
    if (found.length > 0) post({ type: 'results', files: found, ...counts() })
    else post({ type: 'progress', ...counts() })
    found = []
    flushedAt = Date.now()
  }
  const finish = (outcome: 'completed' | 'limit'): void => {
    if (found.length > 0) flush()
    post({ type: 'done', outcome, ...counts() })
  }

  for await (const paths of batched(walkFiles(guard, filters), CONCURRENCY)) {
    const allowed = paths.slice(0, limits.files - searchedFiles - skippedFiles)
    const read = await Promise.all(
      allowed.map(async (path) => ({ path, file: await readSearchable(guard, path) })),
    )
    for (const { path, file } of read) {
      if (file === null) {
        skippedFiles += 1
        continue
      }
      searchedFiles += 1
      const limit = Math.min(limits.matchesPerFile, limits.matches - matchCount)
      const { matches, isTruncated } = findMatches(file.content, expression, limit)
      if (matches.length === 0) continue
      matchCount += matches.length
      found.push({ path, version: file.version, matches, isTruncated })
      if (matchCount >= limits.matches) return finish('limit')
      if (found.length >= SEARCH_LIMITS.filesPerEvent) flush()
    }
    if (allowed.length < paths.length) return finish('limit')
    if (Date.now() - flushedAt >= FLUSH_MS) flush()
  }
  finish('completed')
}
