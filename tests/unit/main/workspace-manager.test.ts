import { mkdir, readFile, rename, symlink, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { showUnsavedDialog } from '../../../src/main/unsaved-dialog'
import {
  createWorkspaceManager,
  STATE_FILE_NAME,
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

let base: string
let userData: string
let folder: string
let manager: WorkspaceManager
let managers: WorkspaceManager[]

function start(): WorkspaceManager {
  const created = createWorkspaceManager({
    getWindow: () => null,
    userDataDirectory: userData,
    documentsDirectory: () => 'unused',
    emitChange: () => undefined,
  })
  managers.push(created)
  return created
}

const choose = (path: string) =>
  electron.showOpenDialog.mockResolvedValueOnce({ canceled: false, filePaths: [path] })

async function open(path: string = folder) {
  choose(path)
  const result = await manager.openFolder()
  if (!result.ok) throw new Error(result.error.code)
  return result.value
}

beforeEach(async () => {
  vi.resetAllMocks()
  base = await temporaryDirectory()
  userData = join(base, 'user-data')
  folder = join(base, 'project')
  await mkdir(userData)
  await mkdir(folder)
  await writeFile(join(folder, 'a.txt'), 'a')
  managers = []
  manager = start()
})

// Stops the watchers.
afterEach(() => managers.forEach((created) => created.dispose()))
afterAll(removeTemporaryDirectories)

const code = (errorCode: string) => ({ ok: false, error: { code: errorCode } })

describe('opening', () => {
  it('returns a live project without any path', async () => {
    const opened = await open()
    expect(opened.project).toMatchObject({ name: 'project', source: 'live' })
    expect(opened.session).toEqual({ expandedPaths: [], openPaths: [], activePath: null })
    expect(JSON.stringify(opened)).not.toContain(basename(base))
  })

  it('reports a cancelled dialog and allows only one at a time', async () => {
    let answer: (value: unknown) => void = () => undefined
    electron.showOpenDialog.mockReturnValueOnce(new Promise((done) => (answer = done)))
    const first = manager.openFolder()
    expect(await manager.openFolder()).toMatchObject(code('NOT_AVAILABLE'))
    answer({ canceled: true, filePaths: [] })
    expect(await first).toMatchObject(code('CANCELLED'))
  })

  it('refuses userData and folders inside it', async () => {
    await mkdir(join(userData, 'inner'))
    for (const path of [userData, join(userData, 'inner')]) {
      choose(path)
      expect(await manager.openFolder()).toMatchObject(code('PERMISSION_DENIED'))
    }
  })

  it('answers an old workspace id with STALE_WORKSPACE', async () => {
    const first = await open()
    const second = await open()
    expect(second.project.id).not.toBe(first.project.id)
    const old = first.project.id
    for (const result of [
      await manager.readFile(old, 'a.txt'),
      await manager.createFile(old, 'b.txt'),
      await manager.listDirectory(old, ''),
      await manager.closeFolder(old),
      await manager.trashEntry(old, 'a.txt'),
    ]) {
      expect(result).toMatchObject(code('STALE_WORKSPACE'))
    }
    expect((await manager.readFile(second.project.id, 'a.txt')).ok).toBe(true)
  })

  it('maps Node errors without paths', async () => {
    const { project } = await open()
    const result = await manager.readFile(project.id, 'missing.txt')
    expect(result).toMatchObject(code('NOT_FOUND'))
    expect(JSON.stringify(result)).not.toContain(basename(base))
  })
})

describe('restore and recent folders', () => {
  const session = { expandedPaths: [], openPaths: ['a.txt'], activePath: 'a.txt' }

  it('returns the open folder after a reload, and the last one after a restart', async () => {
    expect(await manager.restore()).toEqual({ ok: true, value: null })
    const { project } = await open()
    await manager.saveSession(project.id, session)
    expect(await manager.restore()).toEqual({ ok: true, value: { project, session } })

    const restarted = start()
    const [one, two] = await Promise.all([restarted.restore(), restarted.restore()])
    expect(one).toMatchObject({ ok: true, value: { project: { name: 'project' }, session } })
    expect(two).toEqual(one)
    expect(await readFile(join(userData, STATE_FILE_NAME), 'utf8')).toContain('a.txt')
  })

  it('does not restore a closed folder but keeps it in the recent ones', async () => {
    const { project } = await open()
    expect((await manager.closeFolder(project.id)).ok).toBe(true)
    const restarted = start()
    expect(await restarted.restore()).toEqual({ ok: true, value: null })
    const recent = await restarted.getRecentFolders()
    if (!recent.ok) throw new Error(recent.error.code)
    expect(recent.value).toEqual([
      { id: expect.any(String), name: 'project', parentName: basename(base) },
    ])
    expect((await restarted.openRecent(recent.value[0]?.id ?? '')).ok).toBe(true)
    expect(await restarted.openRecent('unknown')).toMatchObject(code('NOT_FOUND'))
  })

  it('forgets a last folder that is missing', async () => {
    await open()
    manager.dispose()
    await rename(folder, join(base, 'moved'))
    const restarted = start()
    expect(await restarted.restore()).toMatchObject(code('NOT_FOUND'))
    expect(await restarted.restore()).toEqual({ ok: true, value: null })
  })

  it('does not follow a junction that replaced a remembered folder', async () => {
    await open()
    manager.dispose()
    await rename(folder, join(base, 'moved'))
    await symlink(join(base, 'moved'), folder, 'junction')
    expect(await start().restore()).toMatchObject(code('NOT_FOUND'))
  })
})

describe('unreadable state file', () => {
  it('answers with a failure and no path instead of throwing', async () => {
    // A directory in its place: reading it fails with something other than `ENOENT`.
    await mkdir(join(userData, 'workspace-state.json'), { recursive: true })
    const current = start()
    for (const result of [
      await current.restore(),
      await current.openRecent('any'),
      await current.getRecentFolders(),
    ]) {
      expect(result).toMatchObject(code('IO_ERROR'))
      expect(JSON.stringify(result)).not.toContain(basename(base))
    }
  })
})

describe('trash', () => {
  const answer = (response: number) => electron.showMessageBox.mockResolvedValueOnce({ response })

  it('asks with Cancel as the default and uses only the Recycle Bin', async () => {
    const { project } = await open()
    answer(1)
    expect(await manager.trashEntry(project.id, 'a.txt')).toMatchObject(code('CANCELLED'))
    expect(electron.trashItem).not.toHaveBeenCalled()
    expect(electron.showMessageBox).toHaveBeenCalledWith(
      expect.objectContaining({ defaultId: 1, cancelId: 1 }),
    )

    answer(0)
    electron.trashItem.mockResolvedValueOnce(undefined)
    expect((await manager.trashEntry(project.id, 'a.txt')).ok).toBe(true)
    expect(electron.trashItem).toHaveBeenCalledWith(join(folder, 'a.txt'))
  })

  it('shows which entry it is by its path inside the folder', async () => {
    await mkdir(join(folder, 'docs'))
    await writeFile(join(folder, 'docs', 'a.txt'), 'b')
    const { project } = await open()
    answer(1)
    await manager.trashEntry(project.id, 'docs/a.txt')
    expect(electron.showMessageBox).toHaveBeenLastCalledWith(
      expect.objectContaining({ detail: 'docs/a.txt' }),
    )
    expect(JSON.stringify(electron.showMessageBox.mock.lastCall)).not.toContain(basename(base))
  })

  it('leaves the file when the Recycle Bin fails', async () => {
    const { project } = await open()
    answer(0)
    electron.trashItem.mockRejectedValueOnce(new Error(`cannot trash ${folder}`))
    const result = await manager.trashEntry(project.id, 'a.txt')
    expect(result).toMatchObject(code('IO_ERROR'))
    expect(JSON.stringify(result)).not.toContain(basename(base))
    expect(await readFile(join(folder, 'a.txt'), 'utf8')).toBe('a')
  })

  it('does nothing if the folder changed while asking', async () => {
    const { project } = await open()
    electron.showMessageBox.mockImplementationOnce(async () => {
      await manager.closeFolder(project.id)
      return { response: 0 }
    })
    expect(await manager.trashEntry(project.id, 'a.txt')).toMatchObject(code('STALE_WORKSPACE'))
    expect(electron.trashItem).not.toHaveBeenCalled()
  })
})

describe('unsaved dialog', () => {
  it.each([
    [true, 0, 'save'],
    [true, 1, 'discard'],
    [true, 2, 'cancel'],
    [false, 0, 'discard'],
    [false, 1, 'cancel'],
  ] as const)('with canSave %s maps button %i to %s', async (canSave, response, choice) => {
    electron.showMessageBox.mockResolvedValueOnce({ response })
    expect(await showUnsavedDialog(null, 2, canSave)).toBe(choice)
  })

  it('never defaults to discarding', async () => {
    electron.showMessageBox.mockResolvedValue({ response: 0 })
    await showUnsavedDialog(null, 1, true)
    await showUnsavedDialog(null, 1, false)
    expect(electron.showMessageBox.mock.calls.map(([options]) => options)).toMatchObject([
      { buttons: ['Save All', "Don't Save", 'Cancel'], defaultId: 0, cancelId: 2 },
      { buttons: ["Don't Save", 'Cancel'], defaultId: 1, cancelId: 1 },
    ])
  })
})
