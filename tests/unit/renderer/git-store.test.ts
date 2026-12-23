import { afterEach, describe, expect, it, vi } from 'vitest'
import type { GitChangedEvent, GitRepositoryState, PlanetoGitApi } from '../../../src/shared/git'
import type { OperationResult, PlanetoApi } from '../../../src/shared/types'

const ok = <T>(value: T): OperationResult<T> => ({ ok: true, value })
const done = ok(undefined)

const readyState = (branch: string): GitRepositoryState => ({
  state: 'ready',
  status: { branch, ahead: 0, behind: 0, changes: [] },
  headCommit: null,
  pendingOperation: null,
  isTruncated: false,
  omittedChanges: 0,
})

function fakeDesktop() {
  let changed: (event: GitChangedEvent) => void = () => {}
  const git = {
    getState: vi.fn<PlanetoGitApi['getState']>(async (id) => ok(readyState(id))),
    trust: vi.fn<PlanetoGitApi['trust']>(async () => done),
    getDiff: vi.fn<PlanetoGitApi['getDiff']>(async (_id, path) =>
      ok({ path, originalPath: path, original: null, modified: 'x\n' }),
    ),
    stage: vi.fn<PlanetoGitApi['stage']>(async () => done),
    unstage: vi.fn<PlanetoGitApi['unstage']>(async () => done),
    discard: vi.fn<PlanetoGitApi['discard']>(async () => done),
    commit: vi.fn<PlanetoGitApi['commit']>(async () => ({
      ok: false,
      error: { code: 'NOT_AVAILABLE', message: 'Nothing is staged.' },
    })),
    listBranches: vi.fn<PlanetoGitApi['listBranches']>(async () => ok([])),
    createBranch: vi.fn<PlanetoGitApi['createBranch']>(async () => done),
    switchBranch: vi.fn<PlanetoGitApi['switchBranch']>(async () => done),
    getLog: vi.fn<PlanetoGitApi['getLog']>(async () => ok([])),
    onChanged: vi.fn((listener: (event: GitChangedEvent) => void) => {
      changed = listener
      return () => {}
    }),
  }
  const workspace = {
    restore: vi.fn(async () => ok(null)),
    saveSession: vi.fn(async () => done),
    confirmUnsaved: vi.fn<PlanetoApi['workspace']['confirmUnsaved']>(async () => ok('cancel')),
    onChange: vi.fn(() => () => {}),
  }
  const window = {
    setUnsavedCount: vi.fn(async () => done),
    onSaveAllRequested: vi.fn(() => () => {}),
    finishClose: vi.fn(async () => done),
  }
  return {
    api: { git, workspace, window } as unknown as PlanetoApi,
    git,
    workspace,
    emit: (workspaceId: string) => changed({ workspaceId }),
  }
}

async function load() {
  const desktop = fakeDesktop()
  vi.stubGlobal('window', { planeto: desktop.api })
  vi.resetModules()
  const { useWorkspaceStore } = await import('../../../src/renderer/state/workspaceStore')
  const { useGitStore } = await import('../../../src/renderer/state/gitStore')
  const { useDiffStore } = await import('../../../src/renderer/state/diffStore')
  const open = async (id: string, source: 'live' | 'demo' = 'live') => {
    useWorkspaceStore.setState({ project: { id, name: id, source } })
    await useGitStore.getState().refresh()
  }
  const dirty = (path: string) =>
    useWorkspaceStore.setState({
      openDocuments: [{ path, isDirty: true }] as unknown as ReturnType<
        typeof useWorkspaceStore.getState
      >['openDocuments'],
    })
  return { desktop, useWorkspaceStore, useDiffStore, state: useGitStore.getState, open, dirty }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('git store', () => {
  it('asks only for a live project', async () => {
    const { desktop, state, open } = await load()
    await open('demo', 'demo')
    expect(desktop.git.getState).not.toHaveBeenCalled()
    await open('first')
    expect(state().repository).toEqual(readyState('first'))
  })

  it('drops an answer for a folder that is no longer open', async () => {
    const { desktop, state, open, useWorkspaceStore } = await load()
    let answer: (result: OperationResult<GitRepositoryState>) => void = () => {}
    desktop.git.getState.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)))
    useWorkspaceStore.setState({ project: { id: 'first', name: 'first', source: 'live' } })
    const second = open('second')
    answer(ok(readyState('first')))
    await second
    expect(state().repository).toEqual(readyState('second'))
  })

  it('refreshes on git:changed of its own folder only', async () => {
    const { desktop, state, open } = await load()
    await open('first')
    desktop.git.getState.mockClear()
    desktop.emit('other')
    expect(desktop.git.getState).not.toHaveBeenCalled()
    desktop.emit('first')
    await state().refresh()
    expect(desktop.git.getState).toHaveBeenCalled()
  })

  it('shows a failed action and keeps the commit message', async () => {
    const { state, open } = await load()
    await open('first')
    state().setMessage('Work')
    await state().commit()
    expect(state()).toMatchObject({
      actionError: 'Nothing is staged.',
      message: 'Work',
      busy: null,
    })
  })

  it('does not switch or discard when the question about unsaved edits is cancelled', async () => {
    const { desktop, state, open, dirty } = await load()
    await open('first')
    dirty('a.txt')
    expect(await state().switchBranch('other')).toBe(false)
    await state().discard(['a.txt'])
    expect(desktop.git.switchBranch).not.toHaveBeenCalled()
    expect(desktop.git.discard).not.toHaveBeenCalled()
    expect(state().actionError).toBeNull()
  })

  it('reloads the documents whose edits were given up, after the action succeeded', async () => {
    const { desktop, state, open, dirty, useWorkspaceStore } = await load()
    await open('first')
    dirty('a.txt')
    const reloadDocument = vi.fn(async () => done)
    useWorkspaceStore.setState({ reloadDocument })
    desktop.workspace.confirmUnsaved.mockResolvedValue(ok('discard'))
    await state().discard(['a.txt'])
    expect(reloadDocument).toHaveBeenCalledWith('a.txt')
  })

  it('does not switch when saving did not clear the edits', async () => {
    const { desktop, state, open, dirty, useWorkspaceStore } = await load()
    await open('first')
    dirty('a.txt')
    useWorkspaceStore.setState({ saveDocument: vi.fn(async () => ok('conflict' as const)) })
    desktop.workspace.confirmUnsaved.mockResolvedValue(ok('save'))
    expect(await state().switchBranch('other')).toBe(false)
    expect(desktop.git.switchBranch).not.toHaveBeenCalled()
    expect(state().actionError).not.toBeNull()
  })

  it('hands both texts to the diff view and labels a missing side', async () => {
    const { state, open, useDiffStore } = await load()
    await open('first')
    expect(await state().openDiff({ path: 'src/a.ts', kind: 'untracked', staged: false })).toBe(
      true,
    )
    expect(useDiffStore.getState().diff).toMatchObject({
      title: 'src/a.ts',
      originalLabel: 'Index (no file)',
      modifiedLabel: 'Working tree',
      original: '',
      modified: 'x\n',
    })
  })
})
