/** Failures that a real temporary directory cannot produce. */
import { link, open, readFile, writeFile } from 'node:fs/promises'
import type * as FsPromises from 'node:fs/promises'
import { join } from 'node:path'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { readTextFile, writeTextFile } from '../../../src/main/workspace/file-service'
import type { GuardContext } from '../../../src/main/workspace/path-guard'
import { createStateFile } from '../../../src/main/workspace/state-file'
import { removeTemporaryDirectories, temporaryDirectory } from './temp-directory'

vi.mock('node:fs/promises', async (importOriginal) => {
  const original = await importOriginal<typeof FsPromises>()
  return {
    ...original,
    link: vi.fn(original.link),
    open: vi.fn(original.open),
    readFile: vi.fn(original.readFile),
    writeFile: vi.fn(original.writeFile),
  }
})

const actual = await vi.importActual<typeof FsPromises>('node:fs/promises')

const errno = (code: string) => Object.assign(new Error(code), { code })

let root: string
let context: GuardContext

beforeEach(async () => {
  vi.mocked(link).mockReset().mockImplementation(actual.link)
  vi.mocked(open).mockReset().mockImplementation(actual.open)
  vi.mocked(readFile).mockReset().mockImplementation(actual.readFile)
  vi.mocked(writeFile).mockReset().mockImplementation(actual.writeFile)
  root = await temporaryDirectory()
  context = { root, protectedDirectory: join(root, '..', 'no-user-data') }
})

afterAll(removeTemporaryDirectories)

describe('creating a file without hard links', () => {
  const create = () =>
    writeTextFile(context, {
      path: 'a.txt',
      content: 'mine',
      eol: 'lf',
      hasBom: false,
      expectedVersion: null,
    })

  beforeEach(() => {
    vi.mocked(link).mockRejectedValue(errno('ENOSYS'))
  })

  it('writes the file directly', async () => {
    expect(await create()).toMatchObject({ value: { status: 'saved' } })
    expect(await actual.readdir(root)).toEqual(['a.txt'])
  })

  it('removes the file it created when writing it fails', async () => {
    const target = join(root, 'a.txt')
    vi.mocked(open).mockImplementation(async (path, flags, mode) => {
      const handle = await actual.open(path, flags, mode)
      if (path === target) handle.sync = () => Promise.reject(errno('ENOSPC'))
      return handle
    })
    await expect(create()).rejects.toMatchObject({ code: 'ENOSPC' })
    expect(await actual.readdir(root)).toEqual([])
  })

  it('keeps a file that somebody else created', async () => {
    const target = join(root, 'a.txt')
    vi.mocked(link).mockImplementation(async () => {
      await actual.writeFile(target, 'theirs')
      throw errno('ENOSYS')
    })
    expect(await create()).toMatchObject({ value: { status: 'conflict' } })
    expect(await actual.readFile(target, 'utf8')).toBe('theirs')
    expect(await actual.readdir(root)).toEqual(['a.txt'])
  })
})

describe.runIf(process.platform === 'win32')('a volume without alternate data streams', () => {
  it.each(['EINVAL', 'ENOTSUP'])('still saves when the stream fails with %s', async (code) => {
    const target = join(root, 'a.txt')
    await actual.writeFile(target, 'old')
    await actual.writeFile(`${target}:Zone.Identifier`, 'mark')
    const file = await readTextFile(context, 'a.txt')
    if (!file.ok) throw new Error(file.error.code)
    vi.mocked(writeFile).mockRejectedValueOnce(errno(code))
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)

    const result = await writeTextFile(context, {
      path: 'a.txt',
      content: 'new',
      eol: file.value.eol,
      hasBom: false,
      expectedVersion: file.value.version,
    })

    expect(result).toMatchObject({ value: { status: 'saved' } })
    expect(await actual.readFile(target, 'utf8')).toBe('new')
    expect(await actual.readdir(root)).toEqual(['a.txt'])
    expect(warn.mock.calls).toEqual([['The Zone.Identifier stream was not kept', code]])
    warn.mockRestore()
  })
})

describe('a state file that cannot be read', () => {
  it.each(['EBUSY', 'EACCES', 'EPERM'])('is neither replaced nor forgotten: %s', async (code) => {
    const file = join(root, 'state.json')
    const first = await createStateFile(file).remember(join(root, 'one'))
    const stored = await actual.readFile(file, 'utf8')
    const state = createStateFile(file)

    for (const attempt of [
      () => state.read(),
      () => state.remember(join(root, 'two')),
      () => state.saveSession(first.id, first.session),
      () => state.clearLastFolder(),
    ]) {
      vi.mocked(readFile).mockRejectedValueOnce(errno(code))
      await expect(attempt()).rejects.toMatchObject({ code })
      expect(await actual.readFile(file, 'utf8')).toBe(stored)
    }
    // Nothing was cached: the next read sees the file.
    expect(await state.read()).toMatchObject({ folders: [{ id: first.id }] })
  })

  it('counts as empty only when it does not exist', async () => {
    const state = createStateFile(join(root, 'missing.json'))
    expect(await state.read()).toMatchObject({ folders: [] })
  })
})
