import { describe, expect, it } from 'vitest'
import {
  entryNameProblem,
  isWorkspacePath,
  WORKSPACE_LIMITS,
} from '../../../src/shared/workspace-protocol'

describe('entryNameProblem', () => {
  it.each(['a', 'main.js', '.gitignore', '.github', 'console.log', 'com10', 'zażółć ✓', 'GIT~1'])(
    'accepts %j',
    (name) => {
      expect(entryNameProblem(name)).toBeNull()
    },
  )

  it.each([
    '',
    '.',
    '..',
    'a.',
    'a ',
    'a/b',
    'a\\b',
    'C:',
    'a:b',
    'a*',
    'a?',
    'a|b',
    '<a>',
    '"a"',
    'a\u0000',
    'a\nb',
    'CON',
    'con.txt',
    'Aux',
    'NUL.tar.gz',
    'com1',
    'LPT9.log',
    'com¹',
    'conin$',
    '.git',
    '.GiT',
    'x'.repeat(WORKSPACE_LIMITS.nameLength + 1),
  ])('rejects %j', (name) => {
    expect(entryNameProblem(name)).not.toBeNull()
  })
})

describe('isWorkspacePath', () => {
  it('accepts relative paths', () => {
    expect(isWorkspacePath('a')).toBe(true)
    expect(isWorkspacePath('src/features/a.ts')).toBe(true)
  })

  it.each([
    '',
    '/a',
    'a/',
    'a//b',
    '../a',
    'a/./b',
    'C:/a',
    'a\\b',
    '.git/config',
    'a/.git',
    1,
    null,
    undefined,
    ['a'],
  ])('rejects %j', (value) => {
    expect(isWorkspacePath(value)).toBe(false)
  })

  it('limits length and depth', () => {
    const depth = WORKSPACE_LIMITS.pathDepth
    expect(isWorkspacePath(new Array(depth).fill('a').join('/'))).toBe(true)
    expect(isWorkspacePath(new Array(depth + 1).fill('a').join('/'))).toBe(false)
    expect(isWorkspacePath(new Array(6).fill('a'.repeat(200)).join('/'))).toBe(false)
  })
})
