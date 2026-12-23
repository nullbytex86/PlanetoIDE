import { describe, expect, it } from 'vitest'
import { branchNameProblem } from '../../../src/shared/git'

describe('branchNameProblem', () => {
  it.each(['main', 'feature/login', 'release-1.2', 'zażółć'])('accepts %s', (name) => {
    expect(branchNameProblem(name)).toBeNull()
  })

  it.each([
    '',
    '-x',
    '--force',
    'a b',
    'a..b',
    'a:b',
    'a~1',
    'a^',
    'a*',
    'a?',
    'a[0]',
    'a\\b',
    'a@{1}',
    '/a',
    'a/',
    'a.lock',
    'HEAD',
    'x'.repeat(201),
  ])('refuses %j', (name) => {
    expect(branchNameProblem(name)).not.toBeNull()
  })
})
