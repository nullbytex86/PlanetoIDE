import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import { createCloseGuard, SAVE_ALL_TIMEOUT_MS } from '../../../src/main/core/close-guard'
import { createChangeBatcher } from '../../../src/main/workspace/change-batcher'
import { createStateFile, parseState } from '../../../src/main/workspace/state-file'
import { watchWorkspace } from '../../../src/main/workspace/watcher'
import type { UnsavedChoice, WorkspaceChange } from '../../../src/shared/types'
import { WORKSPACE_LIMITS } from '../../../src/shared/workspace-protocol'
import { removeTemporaryDirectories, temporaryDirectory } from './temp-directory'

afterAll(removeTemporaryDirectories)
afterEach(() => {
  vi.useRealTimers()
})

describe('state file', () => {
  const session = { expandedPaths: ['src'], openPaths: ['src/a.ts'], activePath: 'src/a.ts' }
  const empty = { version: 1, lastFolderId: null, folders: [] }

  it('persists folders, sessions and the last folder', async () => {
    const directory = await temporaryDirectory()
    const file = join(directory, 'workspace-state.json')
    const state = createStateFile(file)
    const first = await state.remember(join(directory, 'one'))
    const second = await state.remember(join(directory, 'two'))
    await state.saveSession(first.id, session)

    const reloaded = createStateFile(file)
    expect(await reloaded.read()).toMatchObject({
      lastFolderId: second.id,
      folders: [{ id: second.id }, { id: first.id, session }],
    })
    // Opening again keeps the id and the session, and moves the folder to the front.
    expect(await reloaded.remember(join(directory, 'ONE'))).toMatchObject({
      id: first.id,
      session,
    })
    await reloaded.clearLastFolder()
    const data = await createStateFile(file).read()
    expect(data.lastFolderId).toBeNull()
    expect(data.folders.map((folder) => folder.id)).toEqual([first.id, second.id])
    expect(await readdir(directory)).toEqual(['workspace-state.json'])
  })

  it('keeps a limited number of folders and survives concurrent writes', async () => {
    const directory = await temporaryDirectory()
    const file = join(directory, 'state.json')
    const state = createStateFile(file)
    const count = WORKSPACE_LIMITS.recentFolders + 3
    await Promise.all(
      Array.from({ length: count }, (_, index) => state.remember(join(directory, `f${index}`))),
    )
    const stored = parseState(await readFile(file, 'utf8'))
    expect(stored.folders).toHaveLength(WORKSPACE_LIMITS.recentFolders)
    expect(stored.folders[0]?.path).toBe(join(directory, `f${count - 1}`))
  })

  const folder = { id: 'a', path: process.cwd(), lastOpenedAt: 1, session }

  it('accepts a valid file', () => {
    const data = { version: 1, lastFolderId: 'a', folders: [folder] }
    expect(parseState(JSON.stringify(data))).toEqual(data)
  })

  it.each([
    ['garbage', 'not json {'],
    ['an array', '[]'],
    ['another version', JSON.stringify({ ...empty, version: 2 })],
    ['an extra field', JSON.stringify({ ...empty, extra: true })],
    ['a relative path', JSON.stringify({ ...empty, folders: [{ ...folder, path: 'a/b' }] })],
    [
      'a bad session',
      JSON.stringify({
        ...empty,
        folders: [{ ...folder, session: { ...session, openPaths: ['../x'] } }],
      }),
    ],
  ])('treats %s as empty', (_name, json) => {
    expect(parseState(json)).toEqual(empty)
  })

  it('starts empty from a damaged file and repairs it on the next write', async () => {
    const directory = await temporaryDirectory()
    const file = join(directory, 'state.json')
    await writeFile(file, '{"version":1,')
    const state = createStateFile(file)
    expect(await state.read()).toEqual(empty)
    await state.remember(directory)
    expect(parseState(await readFile(file, 'utf8')).folders).toHaveLength(1)
  })
})

describe('change batcher', () => {
  const setup = () => {
    vi.useFakeTimers()
    const changes: WorkspaceChange[] = []
    return { changes, batcher: createChangeBatcher('w', (change) => changes.push(change)) }
  }

  it('joins events for 200 ms, without duplicates, .git or temporary files', () => {
    const { changes, batcher } = setup()
    for (const name of ['src\\a.ts', 'src/a.ts', '.git\\index', '.0f.planeto-tmp', 'b']) {
      batcher.add(name)
    }
    vi.advanceTimersByTime(199)
    expect(changes).toEqual([])
    vi.advanceTimersByTime(1)
    expect(changes).toEqual([{ type: 'changed', workspaceId: 'w', paths: ['src/a.ts', 'b'] }])
    batcher.add('.git')
    vi.advanceTimersByTime(1000)
    expect(changes).toHaveLength(1)
  })

  it('reports overflow for unknown names and too many paths', () => {
    const { changes, batcher } = setup()
    batcher.add('a')
    batcher.add(null)
    vi.advanceTimersByTime(200)
    for (let index = 0; index <= WORKSPACE_LIMITS.changePaths; index += 1) batcher.add(`f${index}`)
    vi.advanceTimersByTime(200)
    batcher.add('c')
    vi.advanceTimersByTime(200)
    expect(changes.map((change) => change.type)).toEqual(['overflow', 'overflow', 'changed'])
  })

  it('emits nothing after dispose', () => {
    const { changes, batcher } = setup()
    batcher.add('a')
    batcher.dispose()
    batcher.add('b')
    vi.advanceTimersByTime(1000)
    expect(changes).toEqual([])
  })
})

describe('watcher', () => {
  it('reports nested changes and then a removed root', async () => {
    const root = join(await temporaryDirectory(), 'root')
    await mkdir(join(root, 'src'), { recursive: true })
    const changes: WorkspaceChange[] = []
    const stop = watchWorkspace(root, 'w', (change) => changes.push(change))
    try {
      await writeFile(join(root, 'src', 'a.txt'), 'a')
      await vi.waitFor(
        () => {
          const paths = changes.flatMap((change) => (change.type === 'changed' ? change.paths : []))
          expect(paths).toContain('src/a.txt')
        },
        { timeout: 5000 },
      )
      await rm(root, { recursive: true, force: true })
      await vi.waitFor(
        () => expect(changes).toContainEqual({ type: 'unavailable', workspaceId: 'w' }),
        { timeout: 8000 },
      )
    } finally {
      stop()
    }
  }, 20_000)
})

describe('close guard', () => {
  const setup = (...answers: UnsavedChoice[]) => {
    const ports = {
      askUnsaved: vi.fn(() => Promise.resolve(answers.shift() ?? 'cancel')),
      requestSaveAll: vi.fn<(requestId: number) => void>(),
      closeWindow: vi.fn(),
    }
    return { ports, guard: createCloseGuard(ports) }
  }
  const settle = () => new Promise((done) => setImmediate(done))

  it('lets a clean window close', () => {
    const { ports, guard } = setup()
    expect(guard.handleClose()).toBe(false)
    expect(ports.askUnsaved).not.toHaveBeenCalled()
  })

  it('asks once and stays on Cancel', async () => {
    const { ports, guard } = setup('cancel')
    guard.setUnsavedCount(2)
    expect(guard.handleClose()).toBe(true)
    expect(guard.handleClose()).toBe(true)
    await settle()
    expect(ports.askUnsaved).toHaveBeenCalledExactlyOnceWith(2, true)
    expect(ports.closeWindow).not.toHaveBeenCalled()
    expect(guard.handleClose()).toBe(true)
  })

  it('closes on Don’t Save and lets that close through', async () => {
    const { ports, guard } = setup('discard')
    guard.setUnsavedCount(1)
    guard.handleClose()
    await settle()
    expect(ports.closeWindow).toHaveBeenCalledOnce()
    expect(guard.handleClose()).toBe(false)
    guard.reset()
    guard.setUnsavedCount(1)
    expect(guard.handleClose()).toBe(true)
  })

  it('closes after Save All only with the right id, success and nothing unsaved', async () => {
    const { ports, guard } = setup('save', 'save', 'save')
    const ask = async () => {
      guard.handleClose()
      await settle()
      return ports.requestSaveAll.mock.lastCall?.[0] ?? -1
    }
    guard.setUnsavedCount(1)

    const first = await ask()
    expect(guard.finishClose(first + 1, true)).toBe(false)
    expect(guard.finishClose(first, false)).toBe(true)
    expect(guard.finishClose(first, true)).toBe(false)

    const second = await ask()
    expect(second).not.toBe(first)
    // Still unsaved according to the last count.
    expect(guard.finishClose(second, true)).toBe(true)
    expect(ports.closeWindow).not.toHaveBeenCalled()

    const third = await ask()
    guard.setUnsavedCount(0)
    expect(guard.finishClose(third, true)).toBe(true)
    expect(ports.closeWindow).toHaveBeenCalledOnce()
  })

  it('expires an unanswered Save All and asks again', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const { ports, guard } = setup('save', 'cancel')
    guard.setUnsavedCount(1)
    guard.handleClose()
    await settle()
    expect(guard.handleClose()).toBe(true)
    expect(ports.askUnsaved).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(SAVE_ALL_TIMEOUT_MS)
    expect(guard.finishClose(1, true)).toBe(false)
    guard.handleClose()
    expect(ports.askUnsaved).toHaveBeenCalledTimes(2)
  })

  it('reports a close that will not happen, so a restart is not left pending', async () => {
    const answers: UnsavedChoice[] = ['cancel', 'save', 'discard']
    const closeAbandoned = vi.fn()
    const requestSaveAll = vi.fn<(requestId: number) => void>()
    const guard = createCloseGuard({
      askUnsaved: () => Promise.resolve(answers.shift() ?? 'cancel'),
      requestSaveAll,
      closeWindow: vi.fn(),
      closeAbandoned,
    })
    guard.setUnsavedCount(1)

    guard.handleClose()
    await settle()
    expect(closeAbandoned).toHaveBeenCalledTimes(1)

    guard.handleClose()
    await settle()
    guard.finishClose(requestSaveAll.mock.lastCall?.[0] ?? -1, false)
    expect(closeAbandoned).toHaveBeenCalledTimes(2)

    guard.handleClose()
    await settle()
    expect(closeAbandoned).toHaveBeenCalledTimes(2)
  })

  it('shows one question at a time', async () => {
    const { guard } = setup('discard')
    const first = guard.confirm(1, false)
    expect(await guard.confirm(1, false)).toBeNull()
    expect(await first).toBe('discard')
  })

  it('ignores an answer about a renderer that is gone, and forgets its count', async () => {
    const { ports, guard } = setup('discard')
    guard.setUnsavedCount(1)
    guard.handleClose()
    guard.reset()
    await settle()
    expect(ports.closeWindow).not.toHaveBeenCalled()
    expect(guard.handleClose()).toBe(false)
  })

  it('treats a failed dialog as Cancel', async () => {
    const { ports, guard } = setup()
    ports.askUnsaved.mockRejectedValueOnce(new Error('no window'))
    expect(await guard.confirm(1, true)).toBe('cancel')
  })
})
