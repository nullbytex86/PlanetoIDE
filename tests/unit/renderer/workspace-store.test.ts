import { afterEach, describe, expect, it, vi } from 'vitest'
import type {
  OperationResult,
  PlanetoApi,
  TextFile,
  WorkspaceChange,
  WorkspaceSession,
  WriteFileOutcome,
  WriteFileRequest,
} from '../../../src/shared/types'

const ok = <T>(value: T): OperationResult<T> => ({ ok: true, value })
const done = ok(undefined)
const missing: OperationResult<never> = {
  ok: false,
  error: { code: 'NOT_FOUND', message: 'Not found.' },
}

const textFile = (content: string, version = content): TextFile => ({
  content,
  version,
  eol: 'lf',
  hasBom: false,
  hasMixedEol: false,
  isReadOnly: false,
})

const EMPTY_SESSION: WorkspaceSession = { expandedPaths: [], openPaths: [], activePath: null }

/** A fake desktop bridge over an in-memory folder. */
function fakeDesktop(files: Record<string, string>, session: WorkspaceSession = EMPTY_SESSION) {
  const disk = new Map(Object.entries(files))
  let change: (event: WorkspaceChange) => void = () => {}
  let saveAllRequest: (requestId: number) => void = () => {}
  let openRequest: () => void = () => {}
  const opened = (id: string) => ok({ project: { id, name: id, source: 'live' }, session } as const)

  const list = (path: string) => {
    const prefix = path === '' ? '' : `${path}/`
    const names = new Map<string, 'file' | 'directory'>()
    for (const file of disk.keys()) {
      if (!file.startsWith(prefix)) continue
      const [name = '', ...rest] = file.slice(prefix.length).split('/')
      names.set(name, rest.length ? 'directory' : 'file')
    }
    return ok({
      entries: [...names].map(([name, kind]) => ({ name, kind, isLink: false })),
      isTruncated: false,
    })
  }

  const workspace = {
    openFolder: vi.fn(async () => opened('second')),
    openRecent: vi.fn(async () => opened('second')),
    restore: vi.fn(async () => opened('first')),
    closeFolder: vi.fn(async () => done),
    getRecentFolders: vi.fn(async () => ok([])),
    saveSession: vi.fn<PlanetoApi['workspace']['saveSession']>(async () => done),
    confirmUnsaved: vi.fn<PlanetoApi['workspace']['confirmUnsaved']>(async () => ok('discard')),
    listDirectory: vi.fn(async (_id: string, path: string) => list(path)),
    readFile: vi.fn(async (_id: string, path: string): Promise<OperationResult<TextFile>> => {
      const content = disk.get(path)
      return content === undefined ? missing : ok(textFile(content))
    }),
    writeFile: vi.fn(
      async (
        _id: string,
        request: WriteFileRequest,
      ): Promise<OperationResult<WriteFileOutcome>> => {
        const current = disk.get(request.path) ?? null
        if (current !== request.expectedVersion) {
          return ok({ status: 'conflict', diskVersion: current })
        }
        disk.set(request.path, request.content)
        return ok({ status: 'saved', version: request.content })
      },
    ),
    createFile: vi.fn(async (_id: string, path: string) => {
      disk.set(path, '')
      return done
    }),
    createDirectory: vi.fn(async () => done),
    renameEntry: vi.fn(async (_id: string, path: string, newName: string) => {
      const next = [...path.split('/').slice(0, -1), newName].join('/')
      for (const [file, content] of [...disk]) {
        if (file !== path && !file.startsWith(`${path}/`)) continue
        disk.delete(file)
        disk.set(next + file.slice(path.length), content)
      }
      return ok(next)
    }),
    trashEntry: vi.fn(async (_id: string, path: string) => {
      for (const file of [...disk.keys()]) {
        if (file === path || file.startsWith(`${path}/`)) disk.delete(file)
      }
      return done
    }),
    onChange: vi.fn((listener: (event: WorkspaceChange) => void) => {
      change = listener
      return () => {}
    }),
  }
  const window = {
    setUnsavedCount: vi.fn<PlanetoApi['window']['setUnsavedCount']>(async () => done),
    onSaveAllRequested: vi.fn((listener: (requestId: number) => void) => {
      saveAllRequest = listener
      return () => {}
    }),
    finishClose: vi.fn<PlanetoApi['window']['finishClose']>(async () => done),
  }

  const system = {
    openRequested: vi.fn(async () => opened('requested')),
    onOpenRequest: vi.fn((listener: () => void) => {
      openRequest = listener
      return () => {}
    }),
  }

  return {
    api: { workspace, window, system } as unknown as PlanetoApi,
    system,
    requestOpen: () => openRequest(),
    disk,
    workspace,
    window,
    emit: (paths: readonly string[], workspaceId = 'first') =>
      change({ type: 'changed', workspaceId, paths }),
    requestSaveAll: (requestId: number) => saveAllRequest(requestId),
  }
}

/** A fresh store per test: it reads `window.planeto` when the module is first evaluated. */
async function load(desktop?: ReturnType<typeof fakeDesktop>) {
  vi.stubGlobal('window', desktop ? { planeto: desktop.api } : {})
  vi.resetModules()
  const module = await import('../../../src/renderer/state/workspaceStore')
  const state = () => module.useWorkspaceStore.getState()
  await state().load()
  const document = (path: string) => state().openDocuments.find((entry) => entry.path === path)
  return { ...module, state, document }
}

const FILES = { 'main.js': 'one', 'src/app.ts': 'app', 'src/lib/util.ts': 'util' }

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('workspaceStore in the demo', () => {
  it('starts as before and refuses to write', async () => {
    const { state, document, selectUnsavedCount } = await load()
    expect(state().project?.source).toBe('demo')
    expect(state().status).toBe('ready')
    expect(state().activeDocumentPath).toBe('src/app.ts')
    expect(state().expandedPaths).toEqual(['src', 'src/components'])
    expect(document('src/app.ts')?.disk).toBeUndefined()

    const original = document('src/app.ts')?.content ?? ''
    state().updateContent('src/app.ts', 'changed')
    expect(document('src/app.ts')?.isDirty).toBe(true)
    expect(selectUnsavedCount(state())).toBe(0)
    expect(await state().saveDocument('src/app.ts')).toMatchObject({
      error: { code: 'NOT_AVAILABLE' },
    })
    expect(await state().createFile('', 'a.js')).toMatchObject({
      error: { code: 'NOT_AVAILABLE' },
    })
    state().updateContent('src/app.ts', original)
    expect(document('src/app.ts')?.isDirty).toBe(false)
  })

  it('stays in the demo when there is no folder to restore', async () => {
    const desktop = fakeDesktop(FILES)
    desktop.workspace.restore.mockResolvedValue(ok(null) as never)
    const { state } = await load(desktop)
    expect(state().project?.source).toBe('demo')
    expect(state().activeDocumentPath).toBe('src/app.ts')
    expect(state().notice).toBeNull()
  })
})

describe('workspaceStore with a folder', () => {
  const session: WorkspaceSession = {
    expandedPaths: ['src', 'src/lib', 'gone'],
    openPaths: ['main.js', 'src/lib/util.ts', 'deleted.js'],
    activePath: 'src/lib/util.ts',
  }

  it('restores folders and tabs and counts what is missing', async () => {
    const { state } = await load(fakeDesktop(FILES, session))
    expect(state().status).toBe('ready')
    expect(state().openDocuments.map((entry) => entry.path)).toEqual(['main.js', 'src/lib/util.ts'])
    expect(state().activeDocumentPath).toBe('src/lib/util.ts')
    expect(state().expandedPaths).toEqual(['src', 'src/lib'])
    expect(state().notice).toContain('1 file')
  })

  it('stays dirty when the user types during a save', async () => {
    const desktop = fakeDesktop(FILES)
    const { state, document, selectUnsavedCount } = await load(desktop)
    await state().openDocument('main.js')
    state().updateContent('main.js', 'two')

    let release = (): void => {}
    const write = desktop.workspace.writeFile.getMockImplementation()
    if (!write) throw new Error('The fake has no write')
    desktop.workspace.writeFile.mockImplementation(async (id, request) => {
      await new Promise<void>((resolve) => (release = resolve))
      return write(id, request)
    })
    const saving = state().saveDocument('main.js')
    expect(state().savingPaths).toEqual(['main.js'])
    await vi.waitFor(() => expect(desktop.workspace.writeFile).toHaveBeenCalled())
    state().updateContent('main.js', 'three')
    release()

    expect(await saving).toEqual(ok('saved'))
    expect(desktop.disk.get('main.js')).toBe('two')
    expect(document('main.js')).toMatchObject({ content: 'three', isDirty: true })
    expect(state().savingPaths).toEqual([])
    expect(selectUnsavedCount(state())).toBe(1)
  })

  it('reports a conflict without overwriting, then overwrites on request', async () => {
    const desktop = fakeDesktop(FILES)
    const { state, document } = await load(desktop)
    await state().openDocument('main.js')
    state().updateContent('main.js', 'mine')
    desktop.disk.set('main.js', 'theirs')

    expect(await state().saveDocument('main.js')).toEqual(ok('conflict'))
    expect(desktop.disk.get('main.js')).toBe('theirs')
    expect(document('main.js')?.disk).toMatchObject({ baseVersion: 'one', diskVersion: 'theirs' })
    expect(await state().overwriteDocument('main.js')).toEqual(ok('saved'))
    expect(desktop.disk.get('main.js')).toBe('mine')
    expect(document('main.js')?.isDirty).toBe(false)
  })

  it('follows outside changes: clean reloads, dirty keeps its text, missing stays open', async () => {
    const desktop = fakeDesktop(FILES)
    const { state, document } = await load(desktop)
    await state().openDocument('main.js')
    await state().openDocument('src/app.ts')
    state().updateContent('src/app.ts', 'mine')

    desktop.disk.set('main.js', 'new')
    desktop.disk.set('src/app.ts', 'theirs')
    desktop.emit(['main.js', 'src'])
    await vi.waitFor(() => expect(document('src/app.ts')?.disk?.diskVersion).toBe('theirs'))
    expect(document('main.js')).toMatchObject({ content: 'new', isDirty: false })
    expect(document('src/app.ts')).toMatchObject({ content: 'mine', isDirty: true })

    desktop.disk.delete('main.js')
    desktop.emit(['main.js'])
    await vi.waitFor(() => expect(document('main.js')?.disk?.diskVersion).toBeNull())
    expect(state().openDocuments).toHaveLength(2)
  })

  it('drops a read that finishes after the folder changed', async () => {
    const desktop = fakeDesktop(FILES)
    const { state } = await load(desktop)
    let release = (): void => {}
    desktop.workspace.readFile.mockImplementationOnce(async () => {
      await new Promise<void>((resolve) => (release = resolve))
      return ok(textFile('old folder'))
    })
    const reading = state().openDocument('main.js')
    expect(await state().openFolder()).toEqual(done)
    release()

    expect(await reading).toMatchObject({ error: { code: 'STALE_WORKSPACE' } })
    expect(state().project?.id).toBe('second')
    expect(state().openDocuments).toEqual([])
  })

  it('keeps open files, edits and expanded folders when a folder is renamed', async () => {
    const desktop = fakeDesktop(FILES, session)
    const { state, document } = await load(desktop)
    state().updateContent('src/lib/util.ts', 'edited')

    expect(await state().renameEntry('src', 'source')).toEqual(ok('source'))
    expect(state().activeDocumentPath).toBe('source/lib/util.ts')
    expect(state().selectedPath).toBe('source/lib/util.ts')
    expect(state().expandedPaths).toEqual(['source', 'source/lib'])
    expect(document('source/lib/util.ts')).toMatchObject({ content: 'edited', isDirty: true })
    expect(await state().saveDocument('source/lib/util.ts')).toEqual(ok('saved'))
    expect(desktop.disk.get('source/lib/util.ts')).toBe('edited')
  })

  it('closes clean tabs of a deleted folder and keeps dirty ones', async () => {
    const desktop = fakeDesktop(FILES)
    const { state, document } = await load(desktop)
    await state().openDocument('src/app.ts')
    await state().openDocument('src/lib/util.ts')
    state().updateContent('src/lib/util.ts', 'edited')

    expect(await state().trashEntry('src')).toEqual(done)
    expect(state().openDocuments.map((entry) => entry.path)).toEqual(['src/lib/util.ts'])
    expect(document('src/lib/util.ts')?.disk?.diskVersion).toBeNull()
    expect(await state().saveDocument('src/lib/util.ts')).toEqual(ok('conflict'))
    expect(await state().overwriteDocument('src/lib/util.ts')).toEqual(ok('saved'))
  })

  it('reports the unsaved count and answers a close request', async () => {
    const desktop = fakeDesktop(FILES)
    const { state } = await load(desktop)
    await state().openDocument('main.js')
    state().updateContent('main.js', 'two')
    expect(desktop.window.setUnsavedCount).toHaveBeenLastCalledWith(1)

    desktop.requestSaveAll(7)
    await vi.waitFor(() => expect(desktop.window.finishClose).toHaveBeenCalledWith(7, true))
    expect(desktop.window.setUnsavedCount).toHaveBeenLastCalledWith(0)
    expect(desktop.disk.get('main.js')).toBe('two')
  })

  it('does not change the folder when saving fails', async () => {
    const desktop = fakeDesktop(FILES)
    const { state } = await load(desktop)
    await state().openDocument('main.js')
    state().updateContent('main.js', 'mine')
    desktop.disk.set('main.js', 'theirs')
    desktop.workspace.confirmUnsaved.mockResolvedValue(ok('save') as never)

    expect(await state().openFolder()).toMatchObject({ error: { code: 'CANCELLED' } })
    expect(desktop.workspace.openFolder).not.toHaveBeenCalled()
    expect(state().project?.id).toBe('first')
    expect(state().notice).toContain('not saved')
  })

  it.each([
    { kind: 'file', gone: 'main.js', removed: 'main.js', source: 'other.js', newName: 'Main.js' },
    { kind: 'folder', gone: 'src/lib/util.ts', removed: 'src', source: 'other', newName: 'SRC' },
  ])(
    'refuses to rename a $kind onto the path of a tab whose file is gone',
    async ({ gone, removed, source, newName }) => {
      const desktop = fakeDesktop({ ...FILES, 'other.js': 'o', 'other/a.ts': 'a' })
      const { state, document } = await load(desktop)
      await state().openDocument(gone)
      state().updateContent(gone, 'unsaved')
      for (const file of [...desktop.disk.keys()]) {
        if (file === removed || file.startsWith(`${removed}/`)) desktop.disk.delete(file)
      }
      desktop.emit([gone])
      await vi.waitFor(() => expect(document(gone)?.disk?.diskVersion).toBeNull())

      expect(await state().renameEntry(source, newName)).toMatchObject({
        error: { code: 'ALREADY_EXISTS' },
      })
      expect(desktop.workspace.renameEntry).not.toHaveBeenCalled()
      expect(state().openDocuments).toHaveLength(1)
      expect(document(gone)).toMatchObject({ content: 'unsaved', isDirty: true })
    },
  )

  it('still renames an open file to another letter case', async () => {
    const { state, document } = await load(fakeDesktop(FILES))
    await state().openDocument('main.js')
    expect(await state().renameEntry('main.js', 'Main.js')).toEqual(ok('Main.js'))
    expect(document('Main.js')).toBeDefined()
  })

  it('is switching from the unsaved question until the other folder is loaded', async () => {
    const desktop = fakeDesktop(FILES)
    const { state } = await load(desktop)
    await state().openDocument('main.js')
    state().updateContent('main.js', 'mine')
    let release = (): void => {}
    const openFolder = desktop.workspace.openFolder.getMockImplementation()
    if (!openFolder) throw new Error('The fake has no openFolder')
    desktop.workspace.openFolder.mockImplementationOnce(async () => {
      await new Promise<void>((resolve) => (release = resolve))
      return openFolder()
    })

    const switching = state().openFolder()
    expect(state().isSwitching).toBe(true)
    await vi.waitFor(() => expect(desktop.workspace.openFolder).toHaveBeenCalled())
    expect(state().isSwitching).toBe(true)
    release()
    expect(await switching).toEqual(done)
    expect(state().isSwitching).toBe(false)
  })

  it('opens a folder named during a switch once the switch ends', async () => {
    const desktop = fakeDesktop(FILES)
    const { state } = await load(desktop)
    let release = (): void => {}
    const openFolder = desktop.workspace.openFolder.getMockImplementation()
    if (!openFolder) throw new Error('The fake has no openFolder')
    desktop.workspace.openFolder.mockImplementationOnce(async () => {
      await new Promise<void>((resolve) => (release = resolve))
      return openFolder()
    })

    const switching = state().openFolder()
    await vi.waitFor(() => expect(desktop.workspace.openFolder).toHaveBeenCalled())
    desktop.requestOpen()
    expect(desktop.system.openRequested).not.toHaveBeenCalled()
    release()
    await switching

    await vi.waitFor(() => expect(state().project?.id).toBe('requested'))
    expect(desktop.system.openRequested).toHaveBeenCalledTimes(1)
  })

  it('stops switching after a cancel, an error and a rejected call', async () => {
    const desktop = fakeDesktop(FILES)
    const { state } = await load(desktop)
    await state().openDocument('main.js')
    state().updateContent('main.js', 'mine')

    desktop.workspace.confirmUnsaved.mockResolvedValueOnce(ok('cancel') as never)
    expect(await state().openFolder()).toMatchObject({ error: { code: 'CANCELLED' } })
    expect(state().isSwitching).toBe(false)

    desktop.workspace.openRecent.mockResolvedValueOnce(missing as never)
    expect(await state().openRecent('x')).toMatchObject({ error: { code: 'NOT_FOUND' } })
    expect(state().isSwitching).toBe(false)

    desktop.workspace.closeFolder.mockRejectedValueOnce(new Error('gone'))
    expect(await state().closeFolder()).toMatchObject({ error: { code: 'INTERNAL' } })
    expect(state().isSwitching).toBe(false)
  })

  it('saves the session after a pause', async () => {
    const desktop = fakeDesktop(FILES)
    const { state } = await load(desktop)
    vi.useFakeTimers()
    await state().openDocument('main.js')
    await vi.advanceTimersByTimeAsync(300)
    expect(desktop.workspace.saveSession).toHaveBeenLastCalledWith('first', {
      expandedPaths: [],
      openPaths: ['main.js'],
      activePath: 'main.js',
    })
  })
})
