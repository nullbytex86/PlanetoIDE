import { describe, expect, it } from 'vitest'
import { isSupportedVersion } from '../../../src/main/git/exec'
import { changesOf, parseBranches, parseLog, parseStatus } from '../../../src/main/git/parse'

const A = 'a'.repeat(40)
const B = 'b'.repeat(40)
const ZERO = '0'.repeat(40)

const status = [
  `# branch.oid ${A}`,
  '# branch.head main',
  '# branch.upstream origin/main',
  '# branch.ab +2 -1',
  `1 MM N... 100644 100644 100644 ${A} ${B} dir/a file.txt`,
  `1 A. N... 000000 100644 100644 ${ZERO} ${B} :(glob)*`,
  `2 R. N... 100644 100644 100644 ${A} ${A} R100 new name`,
  'old name',
  `u UU N... 100644 100644 100644 100644 ${A} ${B} ${A} both.txt`,
  '? -x',
  '! ignored',
  '',
].join('\0')

describe('parseStatus', () => {
  it('reads the headers and every record kind', () => {
    const parsed = parseStatus(status)
    expect(parsed).toMatchObject({ headCommit: A, branch: 'main', ahead: 2, behind: 1 })
    expect(changesOf(parsed.entries, () => true).changes).toEqual([
      { path: 'dir/a file.txt', kind: 'modified', staged: true },
      { path: 'dir/a file.txt', kind: 'modified', staged: false },
      { path: ':(glob)*', kind: 'added', staged: true },
      { path: 'new name', kind: 'renamed', staged: true, originalPath: 'old name' },
      { path: 'both.txt', kind: 'conflicted', staged: false },
      { path: '-x', kind: 'untracked', staged: false },
    ])
    expect(parsed.entries[1]).toMatchObject({ headOid: null, indexOid: B })
    expect(parsed.entries[3]).toMatchObject({ headOid: B })
  })

  it('reads an unborn and a detached head', () => {
    const parsed = parseStatus('# branch.oid (initial)\0# branch.head (detached)\0')
    expect(parsed).toMatchObject({ headCommit: null, branch: null, entries: [] })
  })

  it('counts the changes that cannot be addressed', () => {
    const { changes, omitted } = changesOf(parseStatus(status).entries, (path) => path !== '-x')
    expect(changes).toHaveLength(5)
    expect(omitted).toBe(1)
  })
})

describe('other outputs', () => {
  it('parses branches', () => {
    expect(parseBranches('a\0 \0\0\nmain\0*\0origin/main\0\n')).toEqual([
      { name: 'a', isCurrent: false, upstream: null },
      { name: 'main', isCurrent: true, upstream: 'origin/main' },
    ])
  })

  it('parses a log with an empty subject', () => {
    expect(parseLog(`${A}\0aaaaaaa\0Name\x00100\0\0${B}\0bbbbbbb\0N\x001\0s\0`)).toEqual([
      { id: A, shortId: 'aaaaaaa', authorName: 'Name', authoredAt: 100_000, subject: '' },
      { id: B, shortId: 'bbbbbbb', authorName: 'N', authoredAt: 1000, subject: 's' },
    ])
  })

  it('requires Git 2.38', () => {
    expect(isSupportedVersion('git version 2.55.0.windows.5')).toBe(true)
    expect(isSupportedVersion('git version 2.38.0')).toBe(true)
    expect(isSupportedVersion('git version 2.35.9')).toBe(false)
    expect(isSupportedVersion('something else')).toBe(false)
  })
})
