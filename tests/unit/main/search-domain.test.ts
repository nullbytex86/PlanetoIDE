import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SEARCH_INVOKE, SEARCH_LIMITS, type FileList, type SearchQuery } from '@shared/search'
import { guardedToolInvoke, type ToolWorkspace } from '../../../src/main/core/tool-domain'
import { success } from '../../../src/main/core/ipc-guard'
import { createSerialQueue } from '../../../src/main/core/serial-queue'
import { createSearchController } from '../../../src/main/search/domain'
import type { SearchMessage } from '../../../src/main/search/run'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

const query: SearchQuery = {
  pattern: 'a',
  isRegex: false,
  isCaseSensitive: false,
  isWholeWord: false,
  include: [],
  exclude: [],
}

const workspace: ToolWorkspace = {
  id: 'w',
  root: 'C:\\project',
  guard: { root: 'C:\\project', protectedDirectory: 'C:\\data' },
  mutate: createSerialQueue(),
}

interface FakeWorker {
  readonly send: (message: SearchMessage) => void
  readonly crash: () => void
  readonly terminate: ReturnType<typeof vi.fn<() => void>>
}

interface FakeListing {
  readonly send: (list: FileList) => void
  readonly crash: () => void
  readonly terminate: ReturnType<typeof vi.fn<() => void>>
}

function setup() {
  const events: [string, unknown][] = []
  const workers: FakeWorker[] = []
  const listings: FakeListing[] = []
  let open = true
  const domain = createSearchController(
    {
      getWorkspace: (id) => (open && id === workspace.id ? workspace : null),
      emit: (channel, payload) => events.push([channel, payload]),
      confirm: () => Promise.resolve(null),
      trash: () => Promise.resolve(success()),
    },
    (_job, onMessage, onStopped) => {
      const terminate = vi.fn<() => void>()
      workers.push({ send: onMessage, crash: onStopped, terminate })
      return terminate
    },
    (_job, onList, onStopped) => {
      const terminate = vi.fn<() => void>()
      listings.push({ send: onList, crash: onStopped, terminate })
      return terminate
    },
  )
  const list = (id = 'w', trusted = true, ...extra: unknown[]) =>
    guardedToolInvoke(domain, SEARCH_INVOKE.listFiles, trusted, [id, ...extra])
  const listing = (index: number): FakeListing => {
    const found = listings[index]
    if (found === undefined) throw new Error('no listing')
    return found
  }
  const closeFolder = () => {
    open = false
  }
  const start = (searchId: number, value: unknown = query, id = 'w', trusted = true) =>
    guardedToolInvoke(domain, SEARCH_INVOKE.start, trusted, [id, searchId, value])
  const cancel = (searchId: number) =>
    guardedToolInvoke(domain, SEARCH_INVOKE.cancel, true, ['w', searchId])
  const done = () => events.filter(([channel]) => channel === 'search:done').map(([, e]) => e)
  const worker = (index: number): FakeWorker => {
    const found = workers[index]
    if (found === undefined) throw new Error('no worker')
    return found
  }
  return {
    domain,
    events,
    workers,
    listings,
    start,
    cancel,
    done,
    worker,
    list,
    listing,
    closeFolder,
  }
}

const code = (errorCode: string) => ({ ok: false, error: { code: errorCode } })
const counts = { searchedFiles: 3, skippedFiles: 1 }

describe('search domain', () => {
  it('starts nothing for an unknown sender, bad arguments or a bad expression', async () => {
    const { start, workers } = setup()
    expect(await start(1, query, 'w', false)).toMatchObject(code('UNAUTHORIZED_SENDER'))
    for (const bad of [
      { ...query, pattern: '' },
      { ...query, pattern: 'a'.repeat(SEARCH_LIMITS.patternChars + 1) },
      { ...query, include: Array(SEARCH_LIMITS.globs + 1).fill('a') },
      { ...query, exclude: ['a'.repeat(SEARCH_LIMITS.globChars + 1)] },
      { ...query, extra: true },
      { ...query, isRegex: 'yes' },
      { ...query, isRegex: true, pattern: '(' },
      null,
    ]) {
      expect(await start(1, bad)).toMatchObject(code('INVALID_ARGUMENT'))
    }
    expect(await start(1, query, 'other')).toMatchObject(code('STALE_WORKSPACE'))
    expect(workers).toHaveLength(0)
  })

  it('passes results on and ends with one done event', async () => {
    const { start, events, worker } = setup()
    expect(await start(1)).toEqual(success())
    worker(0).send({ type: 'results', files: [], ...counts })
    worker(0).send({ type: 'done', outcome: 'completed', ...counts })
    worker(0).crash()
    vi.advanceTimersByTime(SEARCH_LIMITS.timeoutMs)
    expect(events).toEqual([
      ['search:results', { workspaceId: 'w', searchId: 1, files: [] }],
      [
        'search:done',
        { workspaceId: 'w', searchId: 1, outcome: 'completed', message: null, ...counts },
      ],
    ])
    expect(worker(0).terminate).toHaveBeenCalledOnce()
  })

  it('cancels the running search when a newer one starts, and refuses an older id', async () => {
    const { start, done, events, worker, workers } = setup()
    await start(2)
    await start(3)
    expect(done()).toMatchObject([{ searchId: 2, outcome: 'cancelled' }])
    expect(worker(0).terminate).toHaveBeenCalledOnce()
    worker(0).send({ type: 'results', files: [], ...counts })
    worker(0).crash()
    expect(events).toHaveLength(1)
    expect(await start(3)).toMatchObject(code('INVALID_ARGUMENT'))
    expect(workers).toHaveLength(2)
  })

  it('cancels at once without waiting for the worker', async () => {
    const { start, cancel, done, worker } = setup()
    await start(1)
    worker(0).send({ type: 'progress', ...counts })
    expect(await cancel(2)).toMatchObject(code('NOT_FOUND'))
    expect(await cancel(1)).toEqual(success())
    expect(done()).toMatchObject([{ outcome: 'cancelled', ...counts }])
    expect(worker(0).terminate).toHaveBeenCalledOnce()
    expect(await cancel(1)).toMatchObject(code('NOT_FOUND'))
  })

  it('terminates a search that takes too long', async () => {
    const { start, done, worker } = setup()
    await start(1)
    vi.advanceTimersByTime(SEARCH_LIMITS.timeoutMs - 1)
    expect(done()).toHaveLength(0)
    vi.advanceTimersByTime(1)
    expect(done()).toMatchObject([{ outcome: 'failed' }])
    expect(worker(0).terminate).toHaveBeenCalledOnce()
  })

  it('reports a worker that stops without finishing', async () => {
    const { start, done, worker } = setup()
    await start(1)
    worker(0).crash()
    worker(0).crash()
    expect(done()).toMatchObject([
      { outcome: 'failed', message: 'The search could not be completed.' },
    ])
  })

  it('terminates on workspace close and lets a reloaded renderer count again', async () => {
    const { domain, start, done, worker } = setup()
    await start(5)
    domain.onWorkspaceClosed('other')
    expect(done()).toHaveLength(0)
    domain.onWorkspaceClosed('w')
    expect(done()).toMatchObject([{ searchId: 5, outcome: 'cancelled' }])
    expect(worker(0).terminate).toHaveBeenCalledOnce()
    expect(await start(1)).toEqual(success())
  })
})

describe('listing files', () => {
  const files: FileList = { paths: ['a.ts'], isTruncated: false }

  it('starts nothing for a foreign sender, bad arguments or another folder', async () => {
    const { list, listings } = setup()
    expect(await list('w', false)).toMatchObject(code('UNAUTHORIZED_SENDER'))
    expect(await list('w', true, 'extra')).toMatchObject(code('INVALID_ARGUMENT'))
    expect(await list('')).toMatchObject(code('INVALID_ARGUMENT'))
    expect(await list('other')).toMatchObject(code('STALE_WORKSPACE'))
    expect(listings).toHaveLength(0)
  })

  it('walks once for requests made meanwhile and stops the worker afterwards', async () => {
    const { list, listings, listing } = setup()
    const both = Promise.all([list(), list()])
    // The handler starts after a microtask of the guard.
    await vi.advanceTimersByTimeAsync(0)
    listing(0).send(files)
    listing(0).crash()
    expect(await both).toEqual([success(files), success(files)])
    expect(listings).toHaveLength(1)
    expect(listing(0).terminate).toHaveBeenCalledOnce()
  })

  it('answers STALE_WORKSPACE when the folder is closed while listing', async () => {
    const { domain, list, listing, closeFolder } = setup()
    const closed = list()
    await vi.advanceTimersByTimeAsync(0)
    domain.onWorkspaceClosed('w')
    expect(await closed).toMatchObject(code('STALE_WORKSPACE'))
    expect(listing(0).terminate).toHaveBeenCalledOnce()

    const late = list()
    await vi.advanceTimersByTimeAsync(0)
    closeFolder()
    listing(1).send(files)
    expect(await late).toMatchObject(code('STALE_WORKSPACE'))
  })

  it('fails when the worker stops or takes too long', async () => {
    const { list, listing } = setup()
    const crashed = list()
    await vi.advanceTimersByTimeAsync(0)
    listing(0).crash()
    expect(await crashed).toMatchObject(code('IO_ERROR'))

    const slow = list()
    await vi.advanceTimersByTimeAsync(SEARCH_LIMITS.timeoutMs)
    expect(await slow).toMatchObject(code('IO_ERROR'))
    expect(listing(1).terminate).toHaveBeenCalledOnce()
  })
})
