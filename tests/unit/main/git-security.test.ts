/**
 * Regressions of the PHASE 4 security review: submodule configuration, links in the way of a
 * branch switch, what trust covers, and what the trust question shows.
 */
import { execFileSync } from 'node:child_process'
import { lstat, mkdir, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type * as Exec from '../../../src/main/git/exec'
import { isSupportedVersion, runGit } from '../../../src/main/git/exec'
import { closeFixtures, committed, createFixture, ready, type Fixture } from './git-helpers'
import { removeTemporaryDirectories } from './temp-directory'

/** Passes everything through; one test acts between two commands. */
vi.mock('../../../src/main/git/exec', async (importOriginal) => {
  const actual = await importOriginal<typeof Exec>()
  return { ...actual, runGit: vi.fn(actual.runGit) }
})

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

afterEach(async () => {
  closeFixtures()
  await removeTemporaryDirectories()
})

const id = 'workspace-1'
const slashes = (path: string) => path.replaceAll('\\', '/')
const exists = (path: string) =>
  lstat(path).then(
    () => true,
    () => false,
  )

/**
 * A submodule whose own configuration has a filter and a file monitor that leave a marker. The
 * superproject's configuration is harmless, so the repository is used without a question.
 */
async function hostileSubmodule(
  gitmodules: boolean,
): Promise<{ fixture: Fixture; marker: string }> {
  const fixture = await createFixture()
  const marker = join(fixture.base, 'submodule-program-ran')
  const script = join(fixture.base, 'program.sh')
  await writeFile(script, `#!/bin/sh\necho ran > "${slashes(marker)}"\ncat\n`)
  const command = `sh '${slashes(script)}'`

  fixture.git('init', '-q', '-b', 'main', 'sub')
  await fixture.write('sub/f.txt', 'a\n')
  fixture.git('-C', 'sub', 'add', '-A')
  fixture.git('-C', 'sub', 'commit', '-q', '-m', 'Sub')
  await fixture.write('a.txt', 'a\n')
  if (gitmodules) {
    // Tracked, so it comes with the project; it outranks `diff.ignoreSubmodules`.
    await fixture.write(
      '.gitmodules',
      '[submodule "sub"]\n\tpath = sub\n\turl = ./sub\n\tignore = none\n',
    )
  }
  fixture.git('add', '-A')
  fixture.git('commit', '-q', '-m', 'Initial')
  fixture.git('branch', 'other')

  fixture.git('-C', 'sub', 'config', 'filter.x.clean', command)
  fixture.git('-C', 'sub', 'config', 'core.fsmonitor', command)
  await fixture.write('sub/.git/info/attributes', '*.txt filter=x\n')
  // The same size, so that the content has to go through the filter to be compared.
  await fixture.write('sub/f.txt', 'b\n')
  await rm(marker, { force: true })
  return { fixture, marker }
}

describe('git in a repository with a hostile submodule', () => {
  it('does not stage a conflicted submodule', async () => {
    const { fixture, marker } = await hostileSubmodule(false)
    const commit = fixture.git('rev-parse', 'HEAD:sub').trim()
    const stages = [1, 2, 3].map((stage) => `160000 ${commit} ${stage}\tsub\n`).join('')
    execFileSync('git', ['update-index', '--index-info'], {
      cwd: fixture.root,
      input: `0 ${'0'.repeat(40)}\tsub\n${stages}`,
    })
    expect(await fixture.domain.handlers['git:stage'](id, ['sub'])).toMatchObject({
      error: { code: 'NOT_AVAILABLE' },
    })
    expect(await exists(marker)).toBe(false)
  })

  it('would run the submodule program without the hardening (the test is meaningful)', async () => {
    const { fixture, marker } = await hostileSubmodule(false)
    fixture.git('switch', 'other')
    expect(await exists(marker)).toBe(true)
  })

  it.each([false, true])(
    'runs nothing of the submodule in any operation (.gitmodules ignore=none: %s)',
    async (gitmodules) => {
      const { fixture, marker } = await hostileSubmodule(gitmodules)
      const git = fixture.domain.handlers
      const step = async (name: string, result: unknown, expected: object = { ok: true }) => {
        expect(result, name).toMatchObject(expected)
        expect(await exists(marker), name).toBe(false)
      }

      await ready(fixture)
      expect(await exists(marker), 'status').toBe(false)
      await step('switch', await git['git:switch-branch'](id, 'other'))
      await step('create', await git['git:create-branch'](id, 'created'))
      await fixture.write('a.txt', 'changed\n')
      await step('diff', await git['git:get-diff'](id, 'a.txt', false))
      await step('stage', await git['git:stage'](id, ['a.txt']))
      await step('stage submodule', await git['git:stage'](id, ['sub']), {
        error: { code: 'NOT_FOUND' },
      })
      await step('staged diff', await git['git:get-diff'](id, 'a.txt', true))
      await step('unstage', await git['git:unstage'](id, ['a.txt']))
      await step('stage again', await git['git:stage'](id, ['a.txt']))
      await step('commit', await git['git:commit'](id, 'x'))
      await fixture.write('a.txt', 'discard me\n')
      await step('discard', await git['git:discard'](id, ['a.txt']))
      await step('switch back', await git['git:switch-branch'](id, 'main'))
    },
  )
})

/** `dir` is replaced by a junction to a folder outside the project. */
async function junction(fixture: Fixture, path: string, files: Record<string, string>) {
  const outside = join(fixture.base, 'outside')
  await mkdir(outside)
  for (const [name, content] of Object.entries(files)) await fixture.write(name, content, outside)
  await rm(join(fixture.root, path), { recursive: true, force: true })
  await symlink(outside, join(fixture.root, path), 'junction')
  return outside
}

async function snapshot(directory: string): Promise<Record<string, string>> {
  const result: Record<string, string> = {}
  for (const name of (await readdir(directory, { recursive: true })).sort()) {
    const path = join(directory, name)
    if ((await lstat(path)).isFile()) result[slashes(name)] = await readFile(path, 'utf8')
  }
  return result
}

async function twoBranches(
  main: Record<string, string>,
  change: (fixture: Fixture) => Promise<void>,
): Promise<Fixture> {
  const fixture = await committed({ 'k.txt': 'k\n', ...main })
  fixture.git('switch', '-q', '-c', 'other')
  await change(fixture)
  fixture.git('add', '-A')
  fixture.git('commit', '-q', '-m', 'Other')
  fixture.git('switch', '-q', 'main')
  return fixture
}

describe('git branch switch and junctions', () => {
  const refused = async (fixture: Fixture, outside: string) => {
    const before = await snapshot(outside)
    expect(await fixture.domain.handlers['git:switch-branch'](id, 'other')).toMatchObject({
      ok: false,
      error: { code: 'NOT_AVAILABLE' },
    })
    expect(await snapshot(outside)).toEqual(before)
    expect(fixture.git('branch', '--show-current').trim()).toBe('main')
  }

  it('does not change a file outside', async () => {
    const fixture = await twoBranches({ 'dir/f.txt': 'main\n' }, (f) =>
      f.write('dir/f.txt', 'other\n'),
    )
    await refused(fixture, await junction(fixture, 'dir', { 'f.txt': 'main\n' }))
  })

  it('does not delete a file outside', async () => {
    const fixture = await twoBranches({ 'dir/f.txt': 'main\n', 'dir/g.txt': 'g\n' }, (f) =>
      rm(join(f.root, 'dir', 'f.txt')),
    )
    await refused(fixture, await junction(fixture, 'dir', { 'f.txt': 'main\n', 'g.txt': 'g\n' }))
  })

  it('does not create a file outside through an untracked junction', async () => {
    const fixture = await twoBranches({}, (f) => f.write('dir/deep/new.txt', 'new\n'))
    await refused(fixture, await junction(fixture, 'dir', { 'x.txt': 'x\n' }))
  })

  it('does not delete outside when a folder with a junction in it becomes a file', async () => {
    const fixture = await twoBranches(
      { 'dir/f.txt': 'f\n', '.gitignore': 'ignored\n' },
      async (f) => {
        await rm(join(f.root, 'dir'), { recursive: true })
        await f.write('dir', 'a file now\n')
      },
    )
    await refused(fixture, await junction(fixture, 'dir/ignored', { 'precious.txt': 'p\n' }))
  })

  it('switches when the junction is not in the way', async () => {
    const fixture = await twoBranches({ 'a.txt': 'main\n' }, (f) => f.write('a.txt', 'other\n'))
    await junction(fixture, 'linked', { 'x.txt': 'x\n' })
    expect(await fixture.domain.handlers['git:switch-branch'](id, 'other')).toMatchObject({
      ok: true,
    })
  })
})

describe('git trust covers what Git reads', () => {
  const unsupported = { state: 'unavailable', reason: 'unsupported' }

  it.each([['include.path'], ['includeIf.gitdir:**.path']])('refuses %s', async (key) => {
    const fixture = await committed({ 'a.txt': 'a\n' })
    await fixture.write('.git/extra', '[core]\n')
    fixture.git('config', key, 'extra')
    expect(await fixture.state()).toMatchObject(unsupported)
    expect(await fixture.domain.handlers['git:trust'](id)).toMatchObject({
      error: { code: 'NOT_AVAILABLE' },
    })
  })

  it('lists the keys of config.worktree and refuses an include in it', async () => {
    const fixture = await committed({ 'a.txt': 'a\n' })
    fixture.git('config', 'extensions.worktreeConfig', 'true')
    await fixture.write('.git/config.worktree', '[filter "x"]\n\tclean = cat\n')
    const state = await fixture.state()
    expect(state.state === 'untrusted' && state.settings).toEqual([
      'filter.x.clean',
      'extensions.worktreeconfig',
    ])
    await fixture.write('.git/config.worktree', '[include]\n\tpath = extra\n')
    expect(await fixture.state()).toMatchObject(unsupported)
  })

  it.each([
    ['oversized', (path: string) => writeFile(path, `#${'x'.repeat(1024 * 1024)}\n`)],
    ['a folder', (path: string) => mkdir(path)],
    ['not a configuration', (path: string) => writeFile(path, '[broken\n')],
  ])('refuses a config.worktree that is %s', async (_name, create) => {
    const fixture = await committed({ 'a.txt': 'a\n' })
    fixture.git('config', 'extensions.worktreeConfig', 'true')
    await create(join(fixture.root, '.git', 'config.worktree'))
    expect(await fixture.state()).toMatchObject(unsupported)
  })

  it('ends trust when the content of the object alternates changes', async () => {
    const fixture = await committed({ 'a.txt': 'a\n' })
    const alternates = '.git/objects/info/alternates'
    await fixture.write(alternates, `${slashes(fixture.base)}\n`)
    expect(await fixture.domain.handlers['git:trust'](id)).toMatchObject({ ok: true })
    await ready(fixture)
    await fixture.write(alternates, '//planeto.invalid/share\n')
    expect(await fixture.state()).toMatchObject({ state: 'untrusted' })
  })
})

describe('git trust question', () => {
  it('names program settings first and says how many are not shown', async () => {
    const fixture = await committed({ 'a.txt': 'a\n' })
    const filler = Array.from({ length: 60 }, (_, index) => `\tk${index} = v\n`).join('')
    const path = join(fixture.root, '.git', 'config')
    const config = await readFile(path, 'utf8')
    await writeFile(path, `${config}[aaa]\n${filler}[filter "x"]\n\tclean = cat\n`)
    fixture.answer = 1
    await fixture.domain.handlers['git:trust'](id)
    const lines = fixture.dialogs.at(-1)?.detail.split('\n') ?? []
    expect(lines[2]).toBe('filter.x.clean')
    expect(lines).toContain('and 11 more')
  })
})

describe('git version', () => {
  it('requires 2.38, the first with safe.bareRepository', () => {
    expect(isSupportedVersion('git version 2.37.9')).toBe(false)
    expect(isSupportedVersion('git version 2.38.0')).toBe(true)
  })
})

describe('git commit of a folder that was closed', () => {
  it('does not commit', async () => {
    const fixture = await committed({ 'a.txt': 'a\n' })
    await fixture.write('a.txt', 'b\n')
    fixture.git('add', 'a.txt')
    const actual = await vi.importActual<typeof Exec>('../../../src/main/git/exec')
    vi.mocked(runGit).mockImplementation(async (file, args, options) => {
      const output = await actual.runGit(file, args, options)
      if (args.includes('user.email')) fixture.close()
      return output
    })
    try {
      expect(await fixture.domain.handlers['git:commit'](id, 'late')).toMatchObject({
        error: { code: 'STALE_WORKSPACE' },
      })
    } finally {
      vi.mocked(runGit).mockImplementation(actual.runGit)
    }
    expect(fixture.git('log', '--format=%s').trim()).toBe('Initial')
  })
})
