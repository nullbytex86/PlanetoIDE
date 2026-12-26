import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createWorkspaceManager,
  type WorkspaceManager,
} from '../../../src/main/workspace/workspace-manager'
import { removeTemporaryDirectories, temporaryDirectory } from './temp-directory'

const electron = vi.hoisted(() => ({
  showOpenDialog: vi.fn(),
  showMessageBox: vi.fn(),
  trashItem: vi.fn(),
}))

vi.mock('electron', () => ({
  dialog: {
    showOpenDialog: electron.showOpenDialog,
    showMessageBox: electron.showMessageBox,
  },
  shell: { trashItem: electron.trashItem },
}))

let folder: string
let manager: WorkspaceManager
let events: string[]

beforeEach(async () => {
  vi.resetAllMocks()
  const base = await temporaryDirectory()
  folder = join(base, 'project')
  await mkdir(join(base, 'user-data'))
  await mkdir(folder)
  await writeFile(join(folder, 'a.txt'), 'a')
  events = []
  manager = createWorkspaceManager({
    getWindow: () => null,
    userDataDirectory: join(base, 'user-data'),
    documentsDirectory: () => 'unused',
    emitChange: () => undefined,
    onOpened: (workspace) => events.push(`open ${workspace.id}`),
    onClosed: (id) => events.push(`close ${id}`),
  })
})

afterEach(() => manager.dispose())
afterAll(removeTemporaryDirectories)

async function open(): Promise<string> {
  electron.showOpenDialog.mockResolvedValueOnce({ canceled: false, filePaths: [folder] })
  const result = await manager.openFolder()
  if (!result.ok) throw new Error(result.error.code)
  return result.value.project.id
}

const code = (errorCode: string) => ({ ok: false, error: { code: errorCode } })

describe('tool lifecycle', () => {
  it('closes the previous folder before opening the next one', async () => {
    const first = await open()
    const second = await open()
    await manager.closeFolder(second)
    expect(events).toEqual([`open ${first}`, `close ${first}`, `open ${second}`, `close ${second}`])
    expect(manager.getToolWorkspace(second)).toBeNull()
  })

  it('closes when the window is gone', async () => {
    const id = await open()
    manager.dispose()
    manager.suspend()
    expect(events).toEqual([`open ${id}`, `close ${id}`])
  })

  it('closes on a renderer reload and opens the same folder again on restore', async () => {
    manager.suspend()
    const id = await open()
    manager.suspend()
    manager.suspend()
    expect(events).toEqual([`open ${id}`, `close ${id}`])
    expect(manager.getToolWorkspace(id)).toBeNull()

    await manager.restore()
    await manager.restore()
    expect(events).toEqual([`open ${id}`, `close ${id}`, `open ${id}`])
    expect(manager.getToolWorkspace(id)).toMatchObject({ id, root: folder })
  })

  it('does not close a suspended folder a second time', async () => {
    const first = await open()
    manager.suspend()
    const second = await open()
    expect(events).toEqual([`open ${first}`, `close ${first}`, `open ${second}`])
  })
})

describe('tool context ports', () => {
  it('shares the dialog lock between questions and the folder dialog', async () => {
    let answer: (value: unknown) => void = () => undefined
    electron.showMessageBox.mockReturnValueOnce(new Promise((done) => (answer = done)))
    const first = manager.confirm({ message: 'Sure?' })
    expect(await manager.confirm({ message: 'Again?' })).toBeNull()
    expect(await manager.openFolder()).toMatchObject(code('NOT_AVAILABLE'))
    answer({ response: 1 })
    expect(await first).toBe(1)
  })

  it('trashes only inside the open folder, behind the path guard', async () => {
    const id = await open()
    const workspace = manager.getToolWorkspace(id)
    if (workspace === null) throw new Error('no workspace')
    expect(await manager.trash(workspace, '../outside')).toMatchObject(code('INVALID_ARGUMENT'))
    expect(await manager.trash(workspace, 'missing.txt')).toMatchObject(code('NOT_FOUND'))
    expect(electron.trashItem).not.toHaveBeenCalled()

    // Callable from inside the mutation queue without deadlocking.
    expect((await workspace.mutate(() => manager.trash(workspace, 'a.txt'))).ok).toBe(true)
    expect(electron.trashItem).toHaveBeenCalledWith(join(folder, 'a.txt'))

    await open()
    expect(await manager.trash(workspace, 'a.txt')).toMatchObject(code('STALE_WORKSPACE'))
  })
})
