import { afterEach, describe, expect, it, vi } from 'vitest'
import type {
  SearchDoneEvent,
  SearchFileResult,
  SearchResultsEvent,
} from '../../../src/shared/search'
import type {
  OperationResult,
  TextFile,
  WriteFileOutcome,
  WriteFileRequest,
} from '../../../src/shared/types'

const ok = <T>(value: T): OperationResult<T> => ({ ok: true, value })
const done = ok(undefined)

const match = (line: number, start: number, end: number) => ({
  range: { start: { line, column: start }, end: { line, column: end } },
  preview: '',
  previewStart: 0,
  previewEnd: 0,
})

const found = (path: string, version: string, isTruncated = false): SearchFileResult => ({
  path,
  version,
  matches: [match(1, 1, 4)],
  isTruncated,
})

async function setup(files: Record<string, Partial<TextFile> & { content: string }>) {
  let results: (event: SearchResultsEvent) => void = () => {}
  let ended: (event: SearchDoneEvent) => void = () => {}
  const search = {
    start: vi.fn(async (): Promise<OperationResult> => done),
    cancel: vi.fn(async () => done),
    onResults: (listener: (event: SearchResultsEvent) => void) => {
      results = listener
      return () => {}
    },
    onDone: (listener: (event: SearchDoneEvent) => void) => {
      ended = listener
      return () => {}
    },
  }
  const readFile = vi.fn(async (_id: string, path: string): Promise<OperationResult<TextFile>> => {
    const file = files[path]
    if (!file) return { ok: false, error: { code: 'NOT_FOUND', message: 'Not found.' } }
    return ok({
      version: 'v1',
      eol: 'lf',
      hasBom: false,
      hasMixedEol: false,
      isReadOnly: false,
      ...file,
    })
  })
  const writeFile = vi.fn(
    async (_id: string, request: WriteFileRequest): Promise<OperationResult<WriteFileOutcome>> =>
      ok(
        request.path === 'raced.txt'
          ? { status: 'conflict', diskVersion: 'v9' }
          : { status: 'saved', version: 'v2' },
      ),
  )
  const workspace = {
    restore: async () =>
      ok({
        project: { id: 'first', name: 'first', source: 'live' },
        session: { expandedPaths: [], openPaths: [], activePath: null },
      }),
    getRecentFolders: async () => ok([]),
    saveSession: async () => done,
    listDirectory: async () => ok({ entries: [], isTruncated: false }),
    readFile,
    writeFile,
    onChange: () => () => {},
  }
  const window = {
    setUnsavedCount: async () => done,
    onSaveAllRequested: () => () => {},
  }
  vi.stubGlobal('window', { planeto: { workspace, window, search } })
  vi.resetModules()
  const { useWorkspaceStore } = await import('../../../src/renderer/state/workspaceStore')
  const module = await import('../../../src/renderer/state/searchStore')
  await useWorkspaceStore.getState().load()
  const store = module.useSearchStore
  const emit = (searchFiles: SearchFileResult[], searchId = store.getState().searchId) =>
    results({ workspaceId: 'first', searchId, files: searchFiles })
  const finish = (
    outcome: SearchDoneEvent['outcome'] = 'completed',
    searchId = store.getState().searchId,
  ) =>
    ended({
      workspaceId: 'first',
      searchId,
      outcome,
      searchedFiles: 3,
      skippedFiles: 1,
      message: null,
    })
  return { ...module, store, useWorkspaceStore, search, readFile, writeFile, emit, finish }
}

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('replaceRanges', () => {
  it('inserts the text literally, on several lines and with surrogate pairs', async () => {
    const { replaceRanges } = await setup({})
    const content = 'foo 😀 foo\nbar foo'
    const matches = [match(1, 1, 4), match(1, 8, 11), match(2, 5, 8)]
    expect(replaceRanges(content, matches, '$1')).toBe('$1 😀 $1\nbar $1')
  })

  it('refuses ranges outside the content or overlapping', async () => {
    const { replaceRanges } = await setup({})
    expect(replaceRanges('abc', [match(2, 1, 2)], 'x')).toBeNull()
    expect(replaceRanges('abc\nd', [match(1, 1, 6)], 'x')).toBeNull()
    expect(replaceRanges('abcdef', [match(1, 1, 4), match(1, 3, 5)], 'x')).toBeNull()
  })
})

describe('searchStore', () => {
  it('debounces typing and ignores events of other searches', async () => {
    const { store, search, emit, finish } = await setup({})
    vi.useFakeTimers()
    store.getState().setInput({ pattern: 'f' })
    store.getState().setInput({ pattern: 'foo', include: 'src, *.ts,' })
    await vi.advanceTimersByTimeAsync(250)
    expect(search.start).toHaveBeenCalledTimes(1)
    expect(search.start).toHaveBeenCalledWith(
      'first',
      store.getState().searchId,
      expect.objectContaining({ pattern: 'foo', include: ['src', '*.ts'], exclude: [] }),
    )
    const old = store.getState().searchId - 1
    emit([found('old.txt', 'v1')], old)
    finish('cancelled', old)
    expect(store.getState()).toMatchObject({ files: [], phase: 'searching' })
    emit([found('a.txt', 'v1')])
    finish('limit')
    expect(store.getState()).toMatchObject({ phase: 'done', outcome: 'limit', skippedFiles: 1 })
    expect(store.getState().files).toHaveLength(1)
  })

  it('cancels, keeps partial results and drops later ones', async () => {
    const { store, search, emit } = await setup({})
    store.setState({ input: { ...store.getState().input, pattern: 'foo' } })
    await store.getState().run()
    emit([found('a.txt', 'v1')])
    store.getState().cancel()
    emit([found('b.txt', 'v1')])
    expect(search.cancel).toHaveBeenCalledWith('first', store.getState().searchId)
    expect(store.getState()).toMatchObject({ phase: 'done', outcome: 'cancelled' })
    expect(store.getState().files).toHaveLength(1)
  })

  it('stops the previous search when the new one is rejected', async () => {
    const { store, search } = await setup({})
    store.setState({ input: { ...store.getState().input, pattern: 'foo', isRegex: true } })
    await store.getState().run()
    const first = store.getState().searchId
    search.start.mockResolvedValueOnce({
      ok: false,
      error: { code: 'INVALID_ARGUMENT', message: 'The regular expression is not valid.' },
    })
    await store.getState().run()
    expect(search.cancel).toHaveBeenCalledWith('first', first)
    expect(store.getState()).toMatchObject({
      phase: 'done',
      error: 'The regular expression is not valid.',
    })
  })

  it('replaces only unchanged, clean, writable and fully listed files', async () => {
    const context = await setup({
      'good.txt': { content: 'foo!', eol: 'crlf', hasBom: true },
      'changed.txt': { content: 'foo', version: 'v5' },
      'dirty.txt': { content: 'foo' },
      'locked.txt': { content: 'foo', isReadOnly: true },
      'mixed.txt': { content: 'foo', hasMixedEol: true },
      'many.txt': { content: 'foo' },
      'raced.txt': { content: 'foo' },
    })
    const { store, useWorkspaceStore, writeFile, emit, finish } = context
    await useWorkspaceStore.getState().openDocument('dirty.txt')
    useWorkspaceStore.getState().updateContent('dirty.txt', 'foo edited')
    store.setState({ input: { ...store.getState().input, pattern: 'foo' } })
    await store.getState().run()
    emit([
      ...['good', 'changed', 'dirty', 'locked', 'mixed', 'raced'].map((name) =>
        found(`${name}.txt`, 'v1'),
      ),
      found('many.txt', 'v1', true),
    ])
    finish()

    await store.getState().replaceAll(store.getState().searchId, 'bar')

    expect(writeFile.mock.calls.map(([, request]) => request)).toEqual([
      {
        path: 'good.txt',
        content: 'bar!',
        eol: 'crlf',
        hasBom: true,
        expectedVersion: 'v1',
      },
      expect.objectContaining({ path: 'raced.txt', expectedVersion: 'v1' }),
    ])
    const { summary } = store.getState()
    expect(summary).toMatchObject({ replacedFiles: 1, replacedMatches: 1 })
    expect(summary?.skipped.map((file) => file.path).sort()).toEqual(
      ['changed', 'dirty', 'locked', 'many', 'mixed', 'raced'].map((name) => `${name}.txt`),
    )
    expect(useWorkspaceStore.getState().openDocuments[0]?.content).toBe('foo edited')
  })

  it('does not replace when the results are limited or of another search', async () => {
    const { store, readFile, emit, finish } = await setup({ 'a.txt': { content: 'foo' } })
    store.setState({ input: { ...store.getState().input, pattern: 'foo' } })
    await store.getState().run()
    emit([found('a.txt', 'v1')])
    finish('limit')
    await store.getState().replaceAll(store.getState().searchId, 'bar')
    store.setState({ outcome: 'completed' })
    await store.getState().replaceAll(store.getState().searchId - 1, 'bar')
    expect(readFile).not.toHaveBeenCalled()
  })

  it('forgets everything when the folder changes', async () => {
    const { store, useWorkspaceStore, emit } = await setup({})
    store.setState({ input: { ...store.getState().input, pattern: 'foo' } })
    await store.getState().run()
    emit([found('a.txt', 'v1')])
    useWorkspaceStore.setState({ project: { id: 'second', name: 'second', source: 'live' } })
    expect(store.getState()).toMatchObject({ files: [], phase: 'idle' })
    expect(store.getState().input.pattern).toBe('')
  })
})
