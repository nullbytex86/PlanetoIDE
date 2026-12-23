import { chmod, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import {
  createDirectory,
  createFile,
  listDirectory,
  readTextFile,
  renameEntry,
  writeTextFile,
} from '../../../src/main/workspace/file-service'
import type { GuardContext } from '../../../src/main/workspace/path-guard'
import { decodeText } from '../../../src/main/workspace/text-codec'
import type { TextFile } from '../../../src/shared/types'
import { WORKSPACE_LIMITS } from '../../../src/shared/workspace-protocol'
import { removeTemporaryDirectories, temporaryDirectory } from './temp-directory'

let root: string
let context: GuardContext

beforeEach(async () => {
  root = await temporaryDirectory()
  context = { root, protectedDirectory: join(root, '..', 'no-user-data') }
})

afterAll(removeTemporaryDirectories)

const put = (name: string, data: string | Uint8Array) => writeFile(join(root, name), data)
const raw = (name: string) => readFile(join(root, name))

async function read(path: string): Promise<TextFile> {
  const result = await readTextFile(context, path)
  if (!result.ok) throw new Error(result.error.code)
  return result.value
}

/** Writes back what `read` returned, with another content. */
const save = (path: string, file: TextFile, content: string) =>
  writeTextFile(context, {
    path,
    content,
    eol: file.eol,
    hasBom: file.hasBom,
    expectedVersion: file.version,
  })

const leftovers = async () => (await readdir(root)).filter((name) => name.includes('planeto'))

describe('round trip', () => {
  const BOM = '\ufeff'
  it.each([
    ['LF', '', '\n', 'lf'],
    ['CRLF', '', '\r\n', 'crlf'],
    ['BOM with LF', BOM, '\n', 'lf'],
    ['BOM with CRLF', BOM, '\r\n', 'crlf'],
  ])('keeps the bytes of %s after editing one line', async (_name, bom, eol, expectedEol) => {
    const original = `${bom}one${eol}zażółć 😀${eol}three${eol}`
    await put('a.txt', original)
    const file = await read('a.txt')
    expect(file).toMatchObject({
      content: 'one\nzażółć 😀\nthree\n',
      eol: expectedEol,
      hasBom: bom !== '',
      hasMixedEol: false,
      isReadOnly: false,
    })

    const result = await save('a.txt', file, file.content.replace('three', 'THREE'))
    expect(result).toMatchObject({ ok: true, value: { status: 'saved' } })
    const expected = Buffer.from(original.replace('three', 'THREE'))
    expect((await raw('a.txt')).equals(expected)).toBe(true)
    const reread = await read('a.txt')
    expect(result.ok && result.value.status === 'saved' && result.value.version).toBe(
      reread.version,
    )
    expect(await leftovers()).toEqual([])
  })

  it.each([
    ['mostly CRLF', 'a\r\nb\r\nc\nd', 'crlf'],
    ['mostly LF', 'a\nb\nc\r\nd', 'lf'],
    ['a lone CR', 'a\rb', 'crlf'],
  ])('unifies mixed endings: %s', async (_name, original, eol) => {
    const decoded = decodeText(Buffer.from(original), 'crlf')
    expect(decoded).toMatchObject({ eol, hasMixedEol: true })
    expect(decoded?.content).not.toContain('\r')
  })

  it('uses the platform default without any line ending', () => {
    expect(decodeText(Buffer.from('a'), 'crlf')).toMatchObject({ eol: 'crlf', hasMixedEol: false })
    expect(decodeText(Buffer.from('a'), 'lf')).toMatchObject({ eol: 'lf' })
  })

  it('keeps a second U+FEFF as content and handles an empty file', async () => {
    await put('a.txt', '\ufeff\ufeffx')
    expect(await read('a.txt')).toMatchObject({ content: '\ufeffx', hasBom: true })
    await put('empty.txt', '')
    expect(await read('empty.txt')).toMatchObject({ content: '', hasBom: false })
  })
})

describe('content limits', () => {
  it.each([
    ['binary', Buffer.from([0x61, 0x00, 0x62])],
    ['invalid UTF-8', Buffer.from([0x61, 0xc3, 0x28])],
    ['UTF-16', Buffer.from('\ufeffa', 'utf16le')],
  ])('rejects %s', async (_name, bytes) => {
    await put('a.bin', bytes)
    expect(await readTextFile(context, 'a.bin')).toMatchObject({
      ok: false,
      error: { code: 'UNSUPPORTED_CONTENT' },
    })
  })

  it('reads up to the limit and not one byte more', async () => {
    await put('max.txt', 'a'.repeat(WORKSPACE_LIMITS.fileBytes))
    await put('over.txt', 'a'.repeat(WORKSPACE_LIMITS.fileBytes + 1))
    expect((await readTextFile(context, 'max.txt')).ok).toBe(true)
    expect(await readTextFile(context, 'over.txt')).toMatchObject({
      ok: false,
      error: { code: 'TOO_LARGE' },
    })
  })

  it('applies the limit to the bytes that would be written', async () => {
    const write = (content: string) =>
      writeTextFile(context, {
        path: 'a.txt',
        content,
        eol: 'crlf',
        hasBom: false,
        expectedVersion: null,
      })
    // One byte over only after LF becomes CRLF.
    const content = `${'a'.repeat(WORKSPACE_LIMITS.fileBytes - 1)}\n`
    expect(await write(content)).toMatchObject({ ok: false, error: { code: 'TOO_LARGE' } })
    await expect(stat(join(root, 'a.txt'))).rejects.toThrow()
    expect((await write(content.slice(1))).ok).toBe(true)
  })

  it('refuses a folder', async () => {
    await mkdir(join(root, 'dir'))
    expect(await readTextFile(context, 'dir')).toMatchObject({
      ok: false,
      error: { code: 'UNSUPPORTED_CONTENT' },
    })
  })
})

describe('conflicts', () => {
  const conflict = (diskVersion: string | null) => ({
    ok: true,
    value: { status: 'conflict', diskVersion },
  })
  const create = (path: string) =>
    writeTextFile(context, {
      path,
      content: 'mine',
      eol: 'lf',
      hasBom: false,
      expectedVersion: null,
    })

  it('does not overwrite a change made outside, until that version is expected', async () => {
    await put('a.txt', 'old')
    const file = await read('a.txt')
    await put('a.txt', 'theirs')
    const theirs = await read('a.txt')
    expect(await save('a.txt', file, 'mine')).toEqual(conflict(theirs.version))
    expect(String(await raw('a.txt'))).toBe('theirs')
    expect(await save('a.txt', theirs, 'mine')).toMatchObject({ value: { status: 'saved' } })
    expect(String(await raw('a.txt'))).toBe('mine')
  })

  it('reports a deleted file and can recreate it', async () => {
    await put('a.txt', 'old')
    const file = await read('a.txt')
    await rm(join(root, 'a.txt'))
    expect(await save('a.txt', file, 'mine')).toEqual(conflict(null))
    await expect(stat(join(root, 'a.txt'))).rejects.toThrow()
    expect(await create('a.txt')).toMatchObject({ value: { status: 'saved' } })
    expect(await leftovers()).toEqual([])
  })

  it('reports a deleted parent folder as a deleted file', async () => {
    await mkdir(join(root, 'dir'))
    await put('dir/a.txt', 'old')
    const file = await read('dir/a.txt')
    await rm(join(root, 'dir'), { recursive: true })
    expect(await save('dir/a.txt', file, 'mine')).toEqual(conflict(null))
  })

  it('never replaces an existing file when expecting none', async () => {
    await put('a.txt', 'theirs')
    const theirs = await read('a.txt')
    expect(await create('a.txt')).toEqual(conflict(theirs.version))
    expect(String(await raw('a.txt'))).toBe('theirs')
  })

  it('reports a file that grew past the limit', async () => {
    await put('a.txt', 'old')
    const file = await read('a.txt')
    await put('a.txt', 'a'.repeat(WORKSPACE_LIMITS.fileBytes + 1))
    expect(await save('a.txt', file, 'mine')).toMatchObject({ value: { status: 'conflict' } })
  })

  it('refuses a read-only file', async () => {
    await put('a.txt', 'old')
    await chmod(join(root, 'a.txt'), 0o444)
    try {
      const file = await read('a.txt')
      expect(file.isReadOnly).toBe(true)
      expect(await save('a.txt', file, 'mine')).toMatchObject({
        ok: false,
        error: { code: 'PERMISSION_DENIED' },
      })
      expect(String(await raw('a.txt'))).toBe('old')
      expect(await leftovers()).toEqual([])
    } finally {
      await chmod(join(root, 'a.txt'), 0o666)
    }
  })
})

describe.runIf(process.platform === 'win32')('Zone.Identifier', () => {
  const mark = '[ZoneTransfer]\r\nZoneId=3\r\n'

  it('stays on a file that is saved', async () => {
    await put('a.txt', 'old')
    await put('a.txt:Zone.Identifier', mark)
    expect(await save('a.txt', await read('a.txt'), 'new')).toMatchObject({
      value: { status: 'saved' },
    })
    expect(String(await raw('a.txt'))).toBe('new')
    expect(String(await raw('a.txt:Zone.Identifier'))).toBe(mark)
    expect(await leftovers()).toEqual([])
  })

  it('is not added to a file without one', async () => {
    await put('a.txt', 'old')
    await save('a.txt', await read('a.txt'), 'new')
    await expect(raw('a.txt:Zone.Identifier')).rejects.toMatchObject({ code: 'ENOENT' })
  })
})

describe('create and rename', () => {
  const exists = { ok: false, error: { code: 'ALREADY_EXISTS' } }

  it('creates only what is missing', async () => {
    expect((await createDirectory(context, 'dir')).ok).toBe(true)
    expect((await createFile(context, 'dir/a.txt')).ok).toBe(true)
    await put('dir/a.txt', 'kept')
    expect(await createFile(context, 'dir/a.txt')).toMatchObject(exists)
    expect(await createDirectory(context, 'dir')).toMatchObject(exists)
    expect(await createFile(context, 'dir')).toMatchObject(exists)
    expect(String(await raw('dir/a.txt'))).toBe('kept')
    // The parent must exist.
    await expect(createDirectory(context, 'x/y')).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('never replaces an entry by renaming', async () => {
    await put('a.txt', 'a')
    await put('b.txt', 'b')
    await mkdir(join(root, 'dir'))
    expect(await renameEntry(context, 'a.txt', 'b.txt')).toMatchObject(exists)
    expect(await renameEntry(context, 'a.txt', 'B.TXT')).toMatchObject(
      process.platform === 'win32' ? exists : { ok: true },
    )
    expect(await renameEntry(context, 'b.txt', 'dir')).toMatchObject(exists)
    expect(String(await raw('b.txt'))).toBe('b')
  })

  it('renames in place, also only the letter case', async () => {
    await mkdir(join(root, 'dir'))
    await put('dir/a.txt', 'a')
    expect(await renameEntry(context, 'dir/a.txt', 'A.txt')).toEqual({
      ok: true,
      value: 'dir/A.txt',
    })
    expect(await readdir(join(root, 'dir'))).toEqual(['A.txt'])
    expect(await renameEntry(context, 'dir', 'Dir2')).toEqual({ ok: true, value: 'Dir2' })
    expect(String(await raw('Dir2/A.txt'))).toBe('a')
  })

  it('rejects a name that is not one', async () => {
    await put('a.txt', 'a')
    for (const name of ['..', 'b/c', '.git', 'CON']) {
      expect(await renameEntry(context, 'a.txt', name)).toMatchObject({
        ok: false,
        error: { code: 'INVALID_ARGUMENT' },
      })
    }
  })
})

describe('listDirectory', () => {
  it('sorts folders first, hides .git and truncates', async () => {
    await mkdir(join(root, '.git'))
    await mkdir(join(root, 'zeta'))
    await put('a10.txt', '')
    await put('a2.txt', '')
    await put('B.txt', '')

    const all = await listDirectory(context, '')
    expect(all.ok && all.value.entries.map((entry) => entry.name)).toEqual([
      'zeta',
      'a2.txt',
      'a10.txt',
      'B.txt',
    ])
    expect(all.ok && all.value.isTruncated).toBe(false)

    const some = await listDirectory(context, '', 2)
    expect(some).toMatchObject({ ok: true, value: { isTruncated: true } })
    expect(some.ok && some.value.entries.map((entry) => entry.name)).toEqual(['zeta', 'a2.txt'])
  })
})
