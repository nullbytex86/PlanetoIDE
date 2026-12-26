import { afterEach, describe, expect, it, vi } from 'vitest'
import type {
  OperationErrorCode,
  OperationResult,
  PickedSavePath,
  PlanetoApi,
  TextFile,
  WriteFileOutcome,
  WriteFileRequest,
} from '../../../src/shared/types'

const ok = <T>(value: T): OperationResult<T> => ({ ok: true, value })
const done = ok(undefined)
const error = (code: OperationErrorCode, message: string): OperationResult<never> => ({
  ok: false,
  error: { code, message },
})
const cancelled = error('CANCELLED', 'Cancelled.')

const textFile = (content: string): TextFile => ({
  content,
  version: content,
  eol: 'crlf',
  hasBom: true,
  hasMixedEol: false,
  isReadOnly: false,
})

/** A fake desktop bridge over an in-memory folder; the version of a file is its content. */
function fakeDesktop(files: Record<string, string>) {
  const disk = new Map(Object.entries(files))
  const opened = (id: string) =>
    ok({
      project: { id, name: id, source: 'live' as const },
      session: { expandedPaths: [], openPaths: [], activePath: null },
    })

  const workspace = {
    openFolder: vi.fn(async () => opened('second')),
    createProject: vi.fn<PlanetoApi['workspace']['createProject']>(async () => opened('new')),
    restore: vi.fn(async () => opened('first')),
    getRecentFolders: vi.fn(async () => ok([])),
    saveSession: vi.fn(async () => done),
    confirmUnsaved: vi.fn<PlanetoApi['workspace']['confirmUnsaved']>(async () => ok('discard')),
    pickFile: vi.fn<PlanetoApi['workspace']['pickFile']>(async () => cancelled),
    pickSavePath: vi.fn<PlanetoApi['workspace']['pickSavePath']>(async () => cancelled),
    listDirectory: vi.fn(async () =>
      ok({
        entries: [...disk.keys()].map((name) => ({ name, kind: 'file' as const, isLink: false })),
        isTruncated: false,
      }),
    ),
    readFile: vi.fn(async (_id: string, path: string): Promise<OperationResult<TextFile>> => {
      const content = disk.get(path)
      return content === undefined ? error('NOT_FOUND', 'Not found.') : ok(textFile(content))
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
    onChange: vi.fn(() => () => {}),
  }
  const window = {
    setUnsavedCount: vi.fn(async () => done),
    onSaveAllRequested: vi.fn(() => () => {}),
  }

  /** The next save dialog answers with `path` and what is on disk there now. */
  const pick = (path: string) =>
    workspace.pickSavePath.mockResolvedValueOnce(
      ok<PickedSavePath>({ path, existingVersion: disk.get(path) ?? null }),
    )

  return { api: { workspace, window } as unknown as PlanetoApi, disk, workspace, pick }
}

async function load(files: Record<string, string> = { 'main.js': 'one', 'other.js': 'two' }) {
  const desktop = fakeDesktop(files)
  vi.stubGlobal('window', { planeto: desktop.api })
  vi.resetModules()
  const module = await import('../../../src/renderer/state/workspaceStore')
  const state = () => module.useWorkspaceStore.getState()
  await state().load()
  const document = (path: string) => state().openDocuments.find((entry) => entry.path === path)
  return { ...desktop, state, document }
}

/** A dialog that stays open until `answer` is called. */
function pending<T>() {
  let answer: (value: T) => void = () => {}
  const promise = new Promise<T>((resolve) => (answer = resolve))
  return { promise, answer: (value: T) => answer(value) }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('createProject', () => {
  it('opens the folder main created', async () => {
    const { state } = await load()
    expect(await state().createProject('new', [])).toEqual(done)
    expect(state().project?.id).toBe('new')
    expect(state().isSwitching).toBe(false)
  })

  it('asks about unsaved changes first', async () => {
    const { state, workspace } = await load()
    await state().openDocument('main.js')
    state().updateContent('main.js', 'mine')
    workspace.confirmUnsaved.mockResolvedValueOnce(ok('cancel'))

    expect(await state().createProject('new', [])).toMatchObject({ error: { code: 'CANCELLED' } })
    expect(workspace.createProject).not.toHaveBeenCalled()
    expect(state().project?.id).toBe('first')
  })

  it.each([cancelled, error('ALREADY_EXISTS', 'That folder already exists.')])(
    'keeps the current folder when main answers $error.code',
    async (answer) => {
      const { state, workspace } = await load()
      await state().openDocument('main.js')
      workspace.createProject.mockResolvedValueOnce(answer)

      expect(await state().createProject('new', [])).toEqual(answer)
      expect(state().project?.id).toBe('first')
      expect(state().openDocuments).toHaveLength(1)
    },
  )
})

describe('openFile', () => {
  it('opens the picked file, reusing a tab that differs only in case', async () => {
    const { state, workspace } = await load()
    workspace.pickFile.mockResolvedValueOnce(ok('main.js'))
    expect(await state().openFile()).toEqual(done)
    workspace.pickFile.mockResolvedValueOnce(ok('MAIN.js'))
    expect(await state().openFile()).toEqual(done)
    expect(state().openDocuments.map((entry) => entry.path)).toEqual(['main.js'])
    expect(state().activeDocumentPath).toBe('main.js')
  })

  it('changes nothing when the dialog is cancelled', async () => {
    const { state } = await load()
    expect(await state().openFile()).toEqual(cancelled)
    expect(state().openDocuments).toEqual([])
  })

  it('drops the pick when the folder changed during the dialog', async () => {
    const { state, workspace } = await load()
    const dialog = pending<OperationResult<string>>()
    workspace.pickFile.mockReturnValueOnce(dialog.promise)
    const opening = state().openFile()
    await state().openFolder()
    dialog.answer(ok('main.js'))

    expect(await opening).toMatchObject({ error: { code: 'STALE_WORKSPACE' } })
    expect(state().openDocuments).toEqual([])
  })
})

describe('saveDocumentAs', () => {
  async function editing(files?: Record<string, string>) {
    const loaded = await load(files)
    await loaded.state().openDocument('main.js')
    loaded.state().updateContent('main.js', 'mine')
    return loaded
  }

  it('writes a new file, opens it and leaves the original as it was', async () => {
    const { state, document, disk, workspace, pick } = await editing()
    pick('copy.js')
    await state().saveDocumentAs('main.js')

    expect(workspace.writeFile).toHaveBeenLastCalledWith('first', {
      path: 'copy.js',
      content: 'mine',
      eol: 'crlf',
      hasBom: true,
      expectedVersion: null,
    })
    expect(disk.get('main.js')).toBe('one')
    expect(document('main.js')).toMatchObject({ content: 'mine', isDirty: true })
    expect(document('copy.js')).toMatchObject({ content: 'mine', isDirty: false })
    expect(state().activeDocumentPath).toBe('copy.js')
    expect(state().savingPaths).toEqual([])
    expect(state().notice).toBeNull()
  })

  it('replaces an existing file with the version the dialog saw, updating its clean tab', async () => {
    const { state, document, disk, pick } = await editing()
    await state().openDocument('other.js')
    pick('Other.js'.toLowerCase())
    await state().saveDocumentAs('main.js')

    expect(disk.get('other.js')).toBe('mine')
    expect(document('other.js')).toMatchObject({ content: 'mine', isDirty: false })
    expect(state().openDocuments).toHaveLength(2)
  })

  it('saves in place when the same file is picked', async () => {
    const { state, document, disk, pick } = await editing()
    pick('main.js')
    await state().saveDocumentAs('main.js')
    expect(disk.get('main.js')).toBe('mine')
    expect(document('main.js')?.isDirty).toBe(false)
    expect(state().openDocuments).toHaveLength(1)
  })

  it('does nothing when the dialog is cancelled', async () => {
    const { state, workspace } = await editing()
    await state().saveDocumentAs('main.js')
    expect(workspace.writeFile).not.toHaveBeenCalled()
    expect(state().activeDocumentPath).toBe('main.js')
    expect(state().notice).toBeNull()
  })

  it('reports a location outside the project', async () => {
    const { state, workspace } = await editing()
    workspace.pickSavePath.mockResolvedValueOnce(
      error('INVALID_ARGUMENT', 'Choose a location inside the project.'),
    )
    await state().saveDocumentAs('main.js')
    expect(workspace.writeFile).not.toHaveBeenCalled()
    expect(state().notice).toBe('Choose a location inside the project.')
  })

  it('does not overwrite a file that changed after the dialog', async () => {
    const { state, document, disk, pick } = await editing()
    pick('other.js')
    disk.set('other.js', 'theirs')
    await state().saveDocumentAs('main.js')

    expect(disk.get('other.js')).toBe('theirs')
    expect(state().notice).toContain('not overwritten')
    expect(state().activeDocumentPath).toBe('main.js')
    expect(document('main.js')?.isDirty).toBe(true)
    expect(state().savingPaths).toEqual([])
  })

  it('refuses a target that is open with unsaved changes', async () => {
    const { state, document, disk, workspace, pick } = await editing()
    await state().openDocument('other.js')
    state().updateContent('other.js', 'unsaved')
    pick('other.js')
    await state().saveDocumentAs('main.js')

    expect(workspace.writeFile).not.toHaveBeenCalled()
    expect(disk.get('other.js')).toBe('two')
    expect(document('other.js')).toMatchObject({ content: 'unsaved', isDirty: true })
    expect(state().notice).toContain('unsaved changes')
  })

  it('writes nothing when the folder changed during the dialog', async () => {
    const { state, workspace } = await editing()
    const dialog = pending<OperationResult<PickedSavePath>>()
    workspace.pickSavePath.mockReturnValueOnce(dialog.promise)
    const saving = state().saveDocumentAs('main.js')
    await state().openFolder()
    dialog.answer(ok({ path: 'copy.js', existingVersion: null }))
    await saving

    expect(workspace.writeFile).not.toHaveBeenCalled()
    expect(state().project?.id).toBe('second')
    expect(state().openDocuments).toEqual([])
    expect(state().notice).toBeNull()
  })

  it('says so when the saved file cannot be opened as text', async () => {
    const { state, disk, pick } = await editing()
    pick('copy.png')
    await state().saveDocumentAs('main.js')
    expect(disk.get('copy.png')).toBe('mine')
    expect(state().notice).toContain('cannot be opened')
    expect(state().activeDocumentPath).toBe('main.js')
  })
})
