import { mkdir, symlink, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { SEARCH_LIMITS, type SearchFileResult, type SearchQuery } from '@shared/search'
import { compileGlobs } from '../../../src/main/search/glob'
import { compileExpression, findMatches } from '../../../src/main/search/matcher'
import {
  listWorkspaceFiles,
  runSearch,
  type RunLimits,
  type SearchMessage,
} from '../../../src/main/search/run'
import { readTextFile } from '../../../src/main/workspace/file-service'
import { removeTemporaryDirectories, temporaryDirectory } from './temp-directory'

afterEach(removeTemporaryDirectories)

const query = (changes: Partial<SearchQuery> = {}): SearchQuery => ({
  pattern: 'needle',
  isRegex: false,
  isCaseSensitive: false,
  isWholeWord: false,
  include: [],
  exclude: [],
  ...changes,
})

async function write(root: string, path: string, content: string | Uint8Array = 'needle') {
  const target = join(root, ...path.split('/'))
  await mkdir(dirname(target), { recursive: true })
  await writeFile(target, content)
}

async function search(
  root: string,
  changes: Partial<SearchQuery> = {},
  limits?: RunLimits,
  protectedDirectory = join(root, '..', 'no-user-data'),
) {
  const messages: SearchMessage[] = []
  await runSearch(
    { guard: { root, protectedDirectory }, query: query(changes) },
    (message) => messages.push(message),
    limits,
  )
  const files: SearchFileResult[] = messages.flatMap((message) =>
    message.type === 'results' ? message.files : [],
  )
  const done = messages.at(-1)
  if (done?.type !== 'done') throw new Error('The search did not finish')
  return { files, done, messages, paths: files.map((file) => file.path).sort() }
}

const columns = (content: string, changes: Partial<SearchQuery>) => {
  const expression = compileExpression(query(changes))
  if (expression === null) throw new Error('invalid')
  return findMatches(content, expression, 100).matches.map((match) => [
    match.range.start.line,
    match.range.start.column,
    match.range.end.column,
  ])
}

describe('globs', () => {
  const matches = (glob: string, path: string) => compileGlobs([glob])?.(path)

  it.each([
    ['*.ts', 'a.ts', true],
    ['*.ts', 'src/deep/a.TS', true],
    ['*.ts', 'a.tsx', false],
    ['src', 'a/src/b.txt', true],
    ['src', 'a/source/b.txt', false],
    ['src/*.ts', 'src/a.ts', true],
    ['src/*.ts', 'x/src/a.ts', false],
    ['src/*.ts', 'src/a/b.ts', false],
    ['src/**/*.ts', 'src/a.ts', true],
    ['src/**/*.ts', 'src/a/b/c.ts', true],
    ['**/test/**', 'a/test/b.ts', true],
    ['src/lib', 'src/lib/a/b.ts', true],
    ['./src/', 'src/a.ts', true],
    ['a?c', 'abc', true],
    ['a?c', 'ac', false],
    ['?', '\u{1F600}', true],
    ['[a].(b)+', '[a].(b)+', true],
  ])('%s against %s: %s', (glob, path, expected) => {
    expect(matches(glob, path)).toBe(expected)
  })

  it('ignores empty globs', () => {
    expect(compileGlobs(['', ' ', '/'])).toBeNull()
  })

  it('does not backtrack exponentially', () => {
    const started = Date.now()
    expect(matches(`${'*a'.repeat(90)}b`, 'a'.repeat(255))).toBe(false)
    expect(matches(`${'**/a/'.repeat(30)}b`, 'a/'.repeat(60) + 'a')).toBe(false)
    expect(Date.now() - started).toBeLessThan(2000)
  })
})

describe('matching', () => {
  it('takes a literal pattern literally', () => {
    expect(columns('a.b aXb -[', { pattern: 'a.b' })).toEqual([[1, 1, 4]])
    expect(columns('x-[y] (1/2)', { pattern: '-[y] (1/2)' })).toEqual([[1, 2, 12]])
  })

  it('follows the case option', () => {
    expect(columns('Needle', {})).toHaveLength(1)
    expect(columns('Needle', { isCaseSensitive: true })).toHaveLength(0)
    expect(columns('ŻÓŁĆ', { pattern: 'żółć' })).toHaveLength(1)
  })

  it('uses Unicode word boundaries', () => {
    const whole = { pattern: 'ja', isWholeWord: true }
    expect(columns('ja jaź źja ja_ ja1 (ja)', whole)).toEqual([
      [1, 1, 3],
      [1, 21, 23],
    ])
    expect(columns('aab ab', { pattern: 'a|ab', isRegex: true, isWholeWord: true })).toEqual([
      [1, 5, 7],
    ])
  })

  it('counts UTF-16 units and lines', () => {
    expect(columns('\n\u{1F600}needle', {})).toEqual([[2, 3, 9]])
  })

  it('skips empty matches, also before astral characters', () => {
    expect(columns('\u{1F600}b\u{1F600}', { pattern: 'b*', isRegex: true })).toEqual([[1, 3, 4]])
    expect(columns('abc', { pattern: '^', isRegex: true })).toEqual([])
  })

  it('rejects invalid expressions, also ones that wrapping would make valid', () => {
    for (const pattern of ['(', 'a)(b', '\\q']) {
      expect(compileExpression(query({ pattern, isRegex: true, isWholeWord: true }))).toBeNull()
    }
  })

  it('cuts long lines around the match without splitting surrogate pairs', () => {
    const line = `${'\u{1F600}'.repeat(200)}needle${'\u{1F600}'.repeat(200)}`
    const [match] = findMatches(line, /needle/gu, 1).matches
    if (match === undefined) throw new Error('no match')
    expect(match.preview.length).toBeLessThanOrEqual(SEARCH_LIMITS.previewChars)
    expect(match.preview.slice(match.previewStart, match.previewEnd)).toBe('needle')
    expect(match.preview).not.toMatch(/\p{Surrogate}/u)
  })

  it('cuts the highlighted part with the preview', () => {
    const [match] = findMatches('a'.repeat(1000), /a+/gu, 1).matches
    expect(match).toMatchObject({ previewStart: 0, previewEnd: SEARCH_LIMITS.previewChars })
    expect(match?.range.end.column).toBe(1001)
  })

  it('reports truncation only when more matches exist', () => {
    expect(findMatches('aaa', /a/gu, 3).isTruncated).toBe(false)
    expect(findMatches('aaaa', /a/gu, 3).isTruncated).toBe(true)
  })
})

describe('searching a folder', () => {
  it('reports the text and version that readFile gives the editor', async () => {
    const root = await temporaryDirectory()
    await write(root, 'bom.txt', '﻿first\r\nzażółć needle\r\n')
    const { files } = await search(root)
    const read = await readTextFile(
      { root, protectedDirectory: join(root, '..', 'no-user-data') },
      'bom.txt',
    )
    if (!read.ok) throw new Error('not readable')
    expect(files).toEqual([
      {
        path: 'bom.txt',
        version: read.value.version,
        isTruncated: false,
        matches: [
          {
            range: { start: { line: 2, column: 8 }, end: { line: 2, column: 14 } },
            preview: 'zażółć needle',
            previewStart: 7,
            previewEnd: 13,
          },
        ],
      },
    ])
  })

  it('counts binary, non UTF-8 and too large files as skipped', async () => {
    const root = await temporaryDirectory()
    await write(root, 'ok.txt')
    await write(root, 'binary.bin', new Uint8Array([110, 0, 110]))
    await write(root, 'latin1.txt', new Uint8Array([0xbf, 0xf3]))
    await write(root, 'large.txt', 'needle'.padEnd(SEARCH_LIMITS.fileBytes + 1, ' '))
    const { paths, done } = await search(root)
    expect(paths).toEqual(['ok.txt'])
    expect(done).toMatchObject({ outcome: 'completed', searchedFiles: 1, skippedFiles: 3 })
  })

  it('skips ignored folders at any depth and in any case', async () => {
    const root = await temporaryDirectory()
    for (const path of [
      'keep/a.txt',
      'keep/build.txt',
      'node_modules/a.txt',
      'keep/Node_Modules/a.txt',
      'keep/deeper/.git/a.txt',
      'keep/DIST/a.txt',
      'build/a.txt',
      'coverage/a.txt',
      'keep/out/a.txt',
    ]) {
      await write(root, path)
    }
    expect((await search(root)).paths).toEqual(['keep/a.txt', 'keep/build.txt'])
  })

  it('applies include and exclude globs', async () => {
    const root = await temporaryDirectory()
    for (const path of ['src/a.ts', 'src/a.test.ts', 'src/gen/b.ts', 'docs/a.md', 'c.ts']) {
      await write(root, path)
    }
    const { paths } = await search(root, { include: ['src'], exclude: ['*.test.ts', 'gen'] })
    expect(paths).toEqual(['src/a.ts'])
  })

  it('does not follow a junction out of the folder, nor enter userData', async () => {
    const root = await temporaryDirectory()
    const outside = await temporaryDirectory()
    await write(outside, 'secret.txt')
    await write(root, 'inside.txt')
    await write(root, 'userdata/state.json')
    await symlink(outside, join(root, 'junction'), 'junction')
    const result = await search(root, {}, undefined, join(root, 'userdata'))
    expect(result.paths).toEqual(['inside.txt'])
  })

  it('stops at the match limit and marks the file it cut', async () => {
    const root = await temporaryDirectory()
    await write(root, 'a.txt', 'needle\n'.repeat(5))
    const { files, done } = await search(root, {}, { matches: 3, matchesPerFile: 10, files: 10 })
    expect(done.outcome).toBe('limit')
    expect(files[0]).toMatchObject({ isTruncated: true })
    expect(files[0]?.matches).toHaveLength(3)
  })

  it('stops a file at its limit and goes on', async () => {
    const root = await temporaryDirectory()
    await write(root, 'a.txt', 'needle needle needle')
    await write(root, 'b.txt')
    const { files, done } = await search(root, {}, { matches: 10, matchesPerFile: 2, files: 10 })
    expect(done.outcome).toBe('completed')
    expect(files.map((file) => [file.matches.length, file.isTruncated])).toEqual([
      [2, true],
      [1, false],
    ])
  })

  it('reports the file limit only when more files exist', async () => {
    const root = await temporaryDirectory()
    for (let index = 0; index < 20; index += 1) await write(root, `${index}.txt`)
    const limits = { matches: 100, matchesPerFile: 10 }
    expect((await search(root, {}, { ...limits, files: 20 })).done.outcome).toBe('completed')
    const limited = await search(root, {}, { ...limits, files: 17 })
    expect(limited.done).toMatchObject({ outcome: 'limit', searchedFiles: 17 })
    expect(limited.files).toHaveLength(17)
  })

  it('reports each file once, in groups of at most filesPerEvent', async () => {
    const root = await temporaryDirectory()
    const count = SEARCH_LIMITS.filesPerEvent * 2 + 5
    for (let index = 0; index < count; index += 1) await write(root, `${index}.txt`)
    const { messages, paths } = await search(root)
    expect(new Set(paths).size).toBe(count)
    for (const message of messages) {
      if (message.type !== 'results') continue
      expect(message.files.length).toBeLessThanOrEqual(SEARCH_LIMITS.filesPerEvent)
    }
  })

  it('fails when the folder is gone', async () => {
    const root = await temporaryDirectory()
    await expect(search(join(root, 'missing'))).rejects.toThrow()
  })
})

describe('listing a folder', () => {
  it('skips ignored folders and links, and reports a cut list', async () => {
    const root = await temporaryDirectory()
    const outside = await temporaryDirectory()
    await write(outside, 'secret.txt')
    for (const path of ['a.ts', 'src/b.ts', 'node_modules/x.js', '.git/config']) {
      await write(root, path)
    }
    await symlink(outside, join(root, 'linked'), 'junction')
    const guard = { root, protectedDirectory: join(outside, 'user-data') }

    const all = await listWorkspaceFiles(guard)
    expect([...all.paths].sort()).toEqual(['a.ts', 'src/b.ts'])
    expect(all.isTruncated).toBe(false)
    expect((await listWorkspaceFiles(guard, 2)).isTruncated).toBe(false)
    const cut = await listWorkspaceFiles(guard, 1)
    expect(cut.paths).toHaveLength(1)
    expect(cut.isTruncated).toBe(true)
  })
})
