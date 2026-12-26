/** New Project, Open File and Save As: what a native dialog returns is not trusted as it is. */
import { mkdir, readdir, symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createWorkspaceManager,
  type WorkspaceManager,
} from '../../../src/main/workspace/workspace-manager'
import { mobilePlatformsOf } from '../../../src/shared/mobile'
import { removeTemporaryDirectories, temporaryDirectory } from './temp-directory'

const electron = vi.hoisted(() => ({
  showOpenDialog: vi.fn(),
  showSaveDialog: vi.fn(),
}))

vi.mock('electron', () => ({
  dialog: {
    showOpenDialog: electron.showOpenDialog,
    showSaveDialog: electron.showSaveDialog,
  },
  shell: {},
}))

let base: string
let userData: string
let folder: string
let outside: string
let manager: WorkspaceManager

beforeEach(async () => {
  vi.resetAllMocks()
  base = await temporaryDirectory()
  userData = join(base, 'user-data')
  folder = join(base, 'project')
  outside = join(base, 'outside')
  await mkdir(userData)
  await mkdir(folder)
  await mkdir(outside)
  await mkdir(join(folder, 'src'))
  await writeFile(join(folder, 'src', 'a.ts'), 'a')
  await writeFile(join(outside, 'secret.txt'), 's')
  await symlink(outside, join(folder, 'linked'), 'junction')
  manager = createWorkspaceManager({
    getWindow: () => null,
    userDataDirectory: userData,
    documentsDirectory: () => base,
    emitChange: () => undefined,
  })
})

afterEach(() => manager.dispose())
afterAll(removeTemporaryDirectories)

const code = (errorCode: string) => ({ ok: false, error: { code: errorCode } })

const chooseOpen = (path: string) =>
  electron.showOpenDialog.mockResolvedValueOnce({ canceled: false, filePaths: [path] })
const chooseSave = (filePath: string) =>
  electron.showSaveDialog.mockResolvedValueOnce({ canceled: false, filePath })

async function open(): Promise<string> {
  chooseOpen(folder)
  const result = await manager.openFolder()
  if (!result.ok) throw new Error(result.error.code)
  return result.value.project.id
}

describe('createProject', () => {
  it('creates an empty folder in Documents and opens it', async () => {
    const result = await manager.createProject('fresh', [])
    expect(result).toMatchObject({ ok: true, value: { project: { name: 'fresh' } } })
    expect(JSON.stringify(result)).not.toContain('planeto-test-')
    expect(await readdir(join(base, 'fresh'))).toEqual([])
  })

  it('creates it in the chosen location, which a cancelled choice keeps', async () => {
    expect(await manager.projectLocation(false)).toEqual({ ok: true, value: base })
    chooseOpen(outside)
    expect(await manager.projectLocation(true)).toEqual({ ok: true, value: outside })
    electron.showOpenDialog.mockResolvedValueOnce({ canceled: true, filePaths: [] })
    expect(await manager.projectLocation(true)).toMatchObject(code('CANCELLED'))
    expect((await manager.createProject('fresh', [])).ok).toBe(true)
    expect(await readdir(join(outside, 'fresh'))).toEqual([])
  })

  it('writes an Xcode project with its folders', async () => {
    expect((await manager.createProject('hello', 'swiftui')).ok).toBe(true)
    expect((await readdir(join(base, 'hello'))).sort()).toEqual([
      '.gitignore',
      'Hello',
      'Hello.xcodeproj',
      'README.md',
    ])
    expect(await readdir(join(base, 'hello', 'Hello.xcodeproj'))).toContain('project.pbxproj')
  })

  it('never replaces what is there', async () => {
    for (const name of ['project', 'user-data']) {
      expect((await manager.createProject(name, ['ios'])).ok).toBe(false)
    }
    expect(await readdir(folder)).not.toContain('package.json')
  })

  it('refuses paths and bad names', async () => {
    for (const name of ['', '..', 'a/b', 'a\\b', 'C:\\new', 'CON', 'dot.']) {
      expect(await manager.createProject(name, []), name).toMatchObject(code('INVALID_ARGUMENT'))
    }
  })

  it('refuses a location behind a link, on a share, in userData or missing', async () => {
    const refused: [string, string][] = [
      [join(folder, 'linked'), 'PERMISSION_DENIED'],
      ['\\\\server\\share', 'INVALID_ARGUMENT'],
      [userData, 'PERMISSION_DENIED'],
      [join(base, 'missing'), 'NOT_FOUND'],
    ]
    for (const [location, errorCode] of refused) {
      chooseOpen(location)
      await manager.projectLocation(true)
      expect(await manager.createProject('new', []), location).toMatchObject(code(errorCode))
    }
    expect(await readdir(outside)).toEqual(['secret.txt'])
    expect(await readdir(userData)).not.toContain('new')
  })

  it('creates an app for the chosen phones', async () => {
    const result = await manager.createProject('fresh', ['android'])
    if (!result.ok) throw new Error(result.error.code)
    const id = result.value.project.id
    const manifest = await manager.readFile(id, 'package.json')
    const config = await manager.readFile(id, 'app.json')
    if (!manifest.ok || !config.ok) throw new Error('template not written')
    expect(mobilePlatformsOf(manifest.value.content, config.value.content)).toEqual(['android'])
    expect(await readdir(join(base, 'fresh'))).toContain('App.tsx')
  })
})

describe('pickFile', () => {
  it('returns a workspace path, starting in the project', async () => {
    const id = await open()
    chooseOpen(join(folder, 'src', 'a.ts'))
    expect(await manager.pickFile(id)).toEqual({ ok: true, value: 'src/a.ts' })
    expect(electron.showOpenDialog).toHaveBeenLastCalledWith(
      expect.objectContaining({ defaultPath: folder }),
    )
  })

  it('refuses a file outside the project, also through a link', async () => {
    const id = await open()
    chooseOpen(join(outside, 'secret.txt'))
    expect(await manager.pickFile(id)).toMatchObject(code('INVALID_ARGUMENT'))
    chooseOpen(`${folder}\\..\\outside\\secret.txt`)
    expect(await manager.pickFile(id)).toMatchObject(code('INVALID_ARGUMENT'))
    chooseOpen('\\\\server\\share\\a.ts')
    expect(await manager.pickFile(id)).toMatchObject(code('INVALID_ARGUMENT'))
    chooseOpen(join(folder, 'linked', 'secret.txt'))
    expect(await manager.pickFile(id)).toMatchObject(code('PERMISSION_DENIED'))
    chooseOpen(join(folder, 'src'))
    expect(await manager.pickFile(id)).toMatchObject(code('UNSUPPORTED_CONTENT'))
  })

  it('reports a cancelled dialog and a folder that changed meanwhile', async () => {
    const id = await open()
    electron.showOpenDialog.mockResolvedValueOnce({ canceled: true, filePaths: [] })
    expect(await manager.pickFile(id)).toMatchObject(code('CANCELLED'))

    electron.showOpenDialog.mockImplementationOnce(async () => {
      await manager.closeFolder(id)
      return { canceled: false, filePaths: [join(folder, 'src', 'a.ts')] }
    })
    expect(await manager.pickFile(id)).toMatchObject(code('STALE_WORKSPACE'))
    expect(await manager.pickFile(id)).toMatchObject(code('STALE_WORKSPACE'))
  })
})

describe('pickSavePath', () => {
  it('reports the version of an existing file and writes nothing', async () => {
    const id = await open()
    const read = await manager.readFile(id, 'src/a.ts')
    if (!read.ok) throw new Error(read.error.code)

    chooseSave(join(folder, 'src', 'a.ts'))
    expect(await manager.pickSavePath(id, 'src/a.ts')).toEqual({
      ok: true,
      value: { path: 'src/a.ts', existingVersion: read.value.version },
    })
    chooseSave(join(folder, 'src', 'b.ts'))
    expect(await manager.pickSavePath(id, 'src/a.ts')).toEqual({
      ok: true,
      value: { path: 'src/b.ts', existingVersion: null },
    })
    expect(await readdir(join(folder, 'src'))).toEqual(['a.ts'])
    expect(electron.showSaveDialog).toHaveBeenLastCalledWith(
      expect.objectContaining({ defaultPath: join(folder, 'src', 'a.ts') }),
    )
  })

  it('refuses a location outside the project, also through a link', async () => {
    const id = await open()
    const refused: [string, string][] = [
      [join(outside, 'new.ts'), 'INVALID_ARGUMENT'],
      [folder, 'INVALID_ARGUMENT'],
      [join(folder, '.git', 'config'), 'INVALID_ARGUMENT'],
      [`${folder}\\src\\a.ts:stream`, 'INVALID_ARGUMENT'],
      [join(folder, 'linked', 'new.ts'), 'PERMISSION_DENIED'],
      [join(folder, 'linked'), 'PERMISSION_DENIED'],
      [join(folder, 'src'), 'ALREADY_EXISTS'],
      [join(folder, 'missing', 'new.ts'), 'NOT_FOUND'],
    ]
    for (const [path, errorCode] of refused) {
      chooseSave(path)
      expect(await manager.pickSavePath(id, 'new.ts'), path).toMatchObject(code(errorCode))
    }
    expect(await readdir(outside)).toEqual(['secret.txt'])
  })

  it('reports a cancelled dialog, and allows one dialog at a time', async () => {
    const id = await open()
    let answer: (value: unknown) => void = () => undefined
    electron.showSaveDialog.mockReturnValueOnce(new Promise((done) => (answer = done)))
    const first = manager.pickSavePath(id, 'a.ts')
    expect(await manager.pickFile(id)).toMatchObject(code('NOT_AVAILABLE'))
    expect(await manager.projectLocation(true)).toMatchObject(code('NOT_AVAILABLE'))
    answer({ canceled: true, filePath: '' })
    expect(await first).toMatchObject(code('CANCELLED'))
  })
})
