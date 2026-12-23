import { execFileSync } from 'node:child_process'
import { mkdir, readFile, stat, symlink, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { resolveRealFile } from '../../../src/main/core/paths'
import {
  createDirectory,
  createFile,
  listDirectory,
  readTextFile,
  renameEntry,
  resolveForTrash,
  writeTextFile,
} from '../../../src/main/workspace/file-service'
import { fsFailure } from '../../../src/main/workspace/fs-errors'
import { resolveExisting, type GuardContext } from '../../../src/main/workspace/path-guard'
import { removeTemporaryDirectories, temporaryDirectory } from './temp-directory'

const isWindows = process.platform === 'win32'
/** Junctions need no privileges on Windows; elsewhere the type is ignored. */
const junction = (target: string, path: string) => symlink(target, path, 'junction')

let base: string
let outside: string
let context: GuardContext

beforeAll(async () => {
  base = await temporaryDirectory()
  outside = join(base, 'outside')
  const root = join(base, 'root')
  await mkdir(join(outside, 'sub'), { recursive: true })
  await mkdir(join(root, 'src', 'deep'), { recursive: true })
  await mkdir(join(root, '.git'))
  await writeFile(join(outside, 'secret.txt'), 'secret')
  await writeFile(join(outside, 'sub', 'secret.txt'), 'secret')
  await writeFile(join(root, 'src', 'deep', 'a.txt'), 'a')
  await writeFile(join(root, 'Long Folder Name.txt'), 'long')
  await junction(outside, join(root, 'linked'))
  await junction(join(root, 'src'), join(root, 'alias'))
  context = { root, protectedDirectory: join(base, 'user-data') }
})

afterAll(removeTemporaryDirectories)

const refused = { ok: false, error: { code: 'PERMISSION_DENIED' } }
const request = (path: string, expectedVersion: string | null = null) => ({
  path,
  content: 'x',
  eol: 'lf' as const,
  hasBom: false,
  expectedVersion,
})

describe('links and junctions', () => {
  it('refuses every operation through a junction in the middle of a path', async () => {
    const results = await Promise.all([
      readTextFile(context, 'linked/secret.txt'),
      readTextFile(context, 'linked/sub/secret.txt'),
      listDirectory(context, 'linked/sub'),
      writeTextFile(context, request('linked/new.txt')),
      writeTextFile(context, request('linked/secret.txt', 'whatever')),
      createFile(context, 'linked/new.txt'),
      createDirectory(context, 'linked/new'),
      renameEntry(context, 'linked/secret.txt', 'stolen.txt'),
      resolveForTrash(context, 'linked/secret.txt'),
    ])
    for (const result of results) expect(result).toMatchObject(refused)
    expect(await readFile(join(outside, 'secret.txt'), 'utf8')).toBe('secret')
    await expect(stat(join(outside, 'new.txt'))).rejects.toThrow()
  })

  it('refuses a junction as the target, also one that points inside the root', async () => {
    for (const path of ['linked', 'alias']) {
      expect(await listDirectory(context, path)).toMatchObject(refused)
      expect(await resolveForTrash(context, path)).toMatchObject(refused)
      expect(await renameEntry(context, path, 'other')).toMatchObject(refused)
    }
    expect(await readTextFile(context, 'alias/deep/a.txt')).toMatchObject(refused)
  })

  it('lists links as links without following them', async () => {
    const result = await listDirectory(context, '')
    if (!result.ok) throw new Error(result.error.message)
    expect(result.value.entries).toEqual([
      { name: 'src', kind: 'directory', isLink: false },
      { name: 'alias', kind: 'file', isLink: true },
      { name: 'linked', kind: 'file', isLink: true },
      { name: 'Long Folder Name.txt', kind: 'file', isLink: false },
    ])
  })

  it('keeps the custom protocols inside their directory', async () => {
    const served = context.root
    expect(await resolveRealFile(join(served, 'src', 'deep', 'a.txt'), served)).toBe(
      join(served, 'src', 'deep', 'a.txt'),
    )
    expect(await resolveRealFile(join(served, 'linked', 'secret.txt'), served)).toBeNull()
    expect(await resolveRealFile(join(served, 'missing.txt'), served)).toBeNull()
  })
})

describe('lexical rules and aliases', () => {
  it.each(['..', '../outside/secret.txt', 'C:', 'C:/Windows', 'a:b', 'CON', 'src/CON.txt', '.git'])(
    'rejects %j',
    async (path) => {
      expect(await resolveExisting(context, path)).toMatchObject({
        ok: false,
        error: { code: 'INVALID_ARGUMENT' },
      })
    },
  )

  it('accepts another letter case on Windows', async () => {
    const result = await resolveExisting(context, 'SRC/Deep/A.TXT')
    if (isWindows) expect(result.ok).toBe(true)
  })

  it('refuses an 8.3 alias', async (test) => {
    if (!isWindows) return test.skip()
    // Ask Windows for the short name; volumes may have 8.3 names disabled.
    // `dir /x` needs no quoted argument; its line reads `... SHORT~1.TXT Long Folder Name.txt`.
    const listing = execFileSync('cmd.exe', ['/d', '/c', 'dir', '/x'], {
      cwd: context.root,
      encoding: 'utf8',
    })
    const short = /(\S+~\S+)\s+Long Folder Name\.txt/.exec(listing)?.[1]
    if (short === undefined) return test.skip()
    expect(await readTextFile(context, short)).toMatchObject(refused)
  })
})

describe('userData', () => {
  it('is inaccessible when the root is its ancestor, and cannot be moved with it', async () => {
    const root = join(await temporaryDirectory(), 'root')
    const userData = join(root, 'AppData', 'PlanetoIDE')
    await mkdir(userData, { recursive: true })
    await writeFile(join(userData, 'workspace-state.json'), '{}')
    await writeFile(join(root, 'free.txt'), '')
    const ancestor: GuardContext = { root, protectedDirectory: userData }
    const file = 'AppData/PlanetoIDE/workspace-state.json'

    const results = await Promise.all([
      readTextFile(ancestor, file),
      writeTextFile(ancestor, request(file, 'v')),
      writeTextFile(ancestor, request('AppData/PlanetoIDE/new.json')),
      createFile(ancestor, 'appdata/planetoide/new.json'),
      listDirectory(ancestor, 'AppData/PlanetoIDE'),
      renameEntry(ancestor, 'AppData', 'Moved'),
      renameEntry(ancestor, 'AppData/PlanetoIDE', 'Moved'),
      resolveForTrash(ancestor, 'AppData'),
      resolveForTrash(ancestor, file),
    ])
    for (const result of results) {
      if (process.platform !== 'win32' && !result.ok && result.error.code === 'NOT_FOUND') continue
      expect(result).toMatchObject(refused)
    }
    expect(await readFile(join(userData, 'workspace-state.json'), 'utf8')).toBe('{}')
    expect((await listDirectory(ancestor, 'AppData')).ok).toBe(true)
    expect((await renameEntry(ancestor, 'free.txt', 'renamed.txt')).ok).toBe(true)
  })

  it('does not treat a sibling with a shared prefix as userData', async () => {
    const root = await temporaryDirectory()
    await mkdir(join(root, 'data-extra'))
    const sibling = { root, protectedDirectory: join(root, 'data') }
    expect((await listDirectory(sibling, 'data-extra')).ok).toBe(true)
  })
})

describe('errors', () => {
  it('never contain an absolute path', async () => {
    const results = await Promise.all([
      readTextFile(context, 'missing.txt').catch(fsFailure),
      listDirectory(context, 'Long Folder Name.txt').catch(fsFailure),
      createDirectory(context, 'missing/child').catch(fsFailure),
      readTextFile(context, 'linked/secret.txt'),
      createFile(context, 'src'),
    ])
    for (const result of results) {
      expect(result.ok).toBe(false)
      const text = JSON.stringify(result)
      expect(text).not.toContain(dirname(base))
      expect(text).not.toMatch(/[\\/]/)
    }
  })

  it.each([
    ['ENOENT', 'NOT_FOUND'],
    ['ENOTDIR', 'NOT_FOUND'],
    ['EEXIST', 'ALREADY_EXISTS'],
    ['ENOTEMPTY', 'ALREADY_EXISTS'],
    ['EACCES', 'PERMISSION_DENIED'],
    ['EPERM', 'PERMISSION_DENIED'],
    ['EROFS', 'PERMISSION_DENIED'],
    ['ENOSPC', 'IO_ERROR'],
  ])('maps %s to %s', (nodeCode, code) => {
    const error = Object.assign(new Error(`${nodeCode}: open 'C:\\secret'`), { code: nodeCode })
    const result = fsFailure(error)
    expect(result.error.code).toBe(code)
    expect(result.error.message).not.toContain('secret')
  })
})
