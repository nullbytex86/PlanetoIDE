/**
 * The threat table of docs/PHASE4.md: every setting that could start a program leaves a marker when
 * it does. Opening and refreshing must never create it.
 */
import { execFileSync } from 'node:child_process'
import { appendFile, copyFile, lstat, mkdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { findGit, gitEnvironment, globalFlags, runGit } from '../../../src/main/git/exec'
import { describeSettings, isAllowedKey } from '../../../src/main/git/preflight'
import { closeFixtures, committed, createFixture, ready, type Fixture } from './git-helpers'
import { removeTemporaryDirectories, temporaryDirectory } from './temp-directory'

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

/** A program that only leaves a file behind. */
async function program(fixture: Fixture): Promise<{ command: string; marker: string }> {
  const marker = join(fixture.base, 'program-ran')
  const script = join(fixture.base, 'program.sh')
  await writeFile(script, `#!/bin/sh\necho ran > "${slashes(marker)}"\ncat\n`)
  return { command: `sh '${slashes(script)}'`, marker }
}

async function touched(): Promise<Fixture> {
  const fixture = await committed({ 'a.txt': 'a\n' })
  await fixture.write('.gitattributes', '*.txt filter=x diff=x merge=x\n')
  // The same size, so that Git has to read the content, through the filter, to compare it.
  await fixture.write('a.txt', 'b\n')
  return fixture
}

describe('git preflight: settings that can run programs', () => {
  it.each([
    ['filter.x.clean'],
    ['filter.x.process'],
    ['diff.x.textconv'],
    ['diff.external'],
    ['hook.x.command'],
    ['gpg.program'],
    ['core.sshCommand'],
    ['core.pager'],
    ['alias.status'],
  ])('%s: opening and refreshing run nothing', async (key) => {
    const fixture = await touched()
    const { command, marker } = await program(fixture)
    fixture.git('config', key, command)
    if (key === 'hook.x.command') fixture.git('config', 'hook.x.event', 'post-index-change')
    await rm(marker, { force: true })

    const state = await fixture.state()
    expect(state).toMatchObject({ state: 'untrusted' })
    expect(state.state === 'untrusted' && state.settings).toContain(key.toLowerCase())
    expect(JSON.stringify(state)).not.toContain('program.sh')
    for (const result of [
      await fixture.domain.handlers['git:stage'](id, ['a.txt']),
      await fixture.domain.handlers['git:get-diff'](id, 'a.txt', false),
      await fixture.domain.handlers['git:list-branches'](id),
      await fixture.domain.handlers['git:get-log'](id, 5),
      await fixture.domain.handlers['git:commit'](id, 'x'),
    ]) {
      expect(result).toMatchObject({ error: { code: 'PERMISSION_DENIED' } })
    }
    expect(await exists(marker)).toBe(false)
  })

  it('the filter would run without the preflight (the test is meaningful)', async () => {
    const fixture = await touched()
    const { command, marker } = await program(fixture)
    fixture.git('config', 'filter.x.clean', command)
    fixture.git('status')
    expect(await exists(marker)).toBe(true)
  })

  it('core.fsmonitor and core.hooksPath are allowed because they are overridden', async () => {
    const fixture = await touched()
    const { command, marker } = await program(fixture)
    await fixture.write('.husky/post-index-change', `#!/bin/sh\necho ran > "${slashes(marker)}"\n`)
    fixture.git('config', 'core.fsmonitor', command)
    fixture.git('config', 'core.hooksPath', '.husky')
    await rm(marker, { force: true })

    await ready(fixture)
    expect(await fixture.domain.handlers['git:stage'](id, ['a.txt'])).toMatchObject({ ok: true })
    expect(await fixture.domain.handlers['git:commit'](id, 'x')).toMatchObject({ ok: true })
    expect(await exists(marker)).toBe(false)
  })

  it('refuses core.worktree and a bare repository, also after trust', async () => {
    const fixture = await committed({ 'a.txt': 'a\n' })
    fixture.git('config', 'core.worktree', slashes(fixture.base))
    expect(await fixture.state()).toMatchObject({ state: 'unavailable', reason: 'unsupported' })

    const bare = await committed({ 'a.txt': 'a\n' })
    bare.git('config', 'core.bare', 'true')
    expect(await bare.state()).toMatchObject({ state: 'unavailable', reason: 'unsupported' })
  })

  it('refuses a work tree redirected by the worktree configuration, after trust', async () => {
    const fixture = await committed({ 'a.txt': 'a\n' })
    await fixture.write(
      '.git/config.worktree',
      `[core]\n\tworktree = ${slashes(join(fixture.base, 'home'))}\n`,
    )
    fixture.git('config', 'extensions.worktreeConfig', 'true')
    expect(await fixture.state()).toMatchObject({ state: 'untrusted' })
    expect(await fixture.domain.handlers['git:trust'](id)).toMatchObject({ ok: true })
    expect(await fixture.state()).toMatchObject({ state: 'unavailable', reason: 'unsupported' })
  })

  it('ends trust when the worktree configuration changes', async () => {
    const fixture = await committed({ 'a.txt': 'a\n' })
    fixture.git('config', 'extensions.worktreeConfig', 'true')
    await fixture.domain.handlers['git:trust'](id)
    await ready(fixture)
    await fixture.write('.git/config.worktree', '[filter "x"]\n\tclean = cat\n')
    expect(await fixture.state()).toMatchObject({ state: 'untrusted' })
  })

  it('does not follow an include on a network share before trust', async () => {
    const fixture = await committed({ 'a.txt': 'a\n' })
    await appendFile(
      join(fixture.root, '.git', 'config'),
      '[include]\n\tpath = //planeto.invalid/share/config\n',
    )
    const started = Date.now()
    expect(await fixture.state()).toMatchObject({ state: 'unavailable', reason: 'unsupported' })
    expect(Date.now() - started).toBeLessThan(10_000)
  })

  it('refuses commondir and reports object alternates', async () => {
    const fixture = await committed({ 'a.txt': 'a\n' })
    await fixture.write('.git/objects/info/alternates', `${slashes(fixture.base)}\n`)
    expect(await fixture.state()).toMatchObject({
      state: 'untrusted',
      settings: ['objects/info/alternates'],
    })
    await fixture.write('.git/commondir', '.\n')
    expect(await fixture.state()).toMatchObject({ state: 'unavailable', reason: 'unsupported' })
  })
})

describe('git trust', () => {
  it('asks natively, defaults to nothing and ends when the configuration changes', async () => {
    const fixture = await touched()
    fixture.git('config', 'filter.y.clean', 'cat')

    fixture.answer = 1
    expect(await fixture.domain.handlers['git:trust'](id)).toMatchObject({
      error: { code: 'CANCELLED' },
    })
    expect(await fixture.state()).toMatchObject({ state: 'untrusted' })

    fixture.answer = 0
    expect(await fixture.domain.handlers['git:trust'](id)).toMatchObject({ ok: true })
    expect(fixture.dialogs.at(-1)?.detail).toContain('filter.y.clean')
    expect(fixture.dialogs.at(-1)?.detail).toContain('run programs on your computer')
    await ready(fixture)

    fixture.git('config', 'filter.y.smudge', 'cat')
    expect(await fixture.state()).toMatchObject({ state: 'untrusted' })
  })

  it('is refused when the configuration changes while the question is open', async () => {
    const fixture = await touched()
    fixture.git('config', 'filter.y.clean', 'cat')
    fixture.onDialog = async () => {
      fixture.git('config', 'filter.y.smudge', 'cat')
    }
    expect(await fixture.domain.handlers['git:trust'](id)).toMatchObject({
      error: { code: 'CANCELLED' },
    })
    expect(await fixture.state()).toMatchObject({ state: 'untrusted' })
  })

  it('ends when the folder is closed', async () => {
    const fixture = await touched()
    fixture.git('config', 'filter.y.clean', 'cat')
    await fixture.domain.handlers['git:trust'](id)
    fixture.domain.onWorkspaceClosed(id)
    expect(await fixture.state()).toMatchObject({ state: 'untrusted' })
  })
})

describe('git allowlist', () => {
  it('accepts the everyday keys and nothing near them', () => {
    for (const key of [
      'core.autocrlf',
      'core.hookspath',
      'user.email',
      'branch.feature/a.b.merge',
      'remote.origin.url',
      'submodule.lib.url',
    ]) {
      expect(isAllowedKey(key), key).toBe(true)
    }
    for (const key of [
      'core.worktree',
      'core.sshcommand',
      'include.path',
      'includeif.x.path',
      'remote.origin.uploadpack',
      'remote.origin.proxy',
      'filter.lfs.clean',
      'credential.helper',
      'protocol.allow',
      'branch.merge',
    ]) {
      expect(isAllowedKey(key), key).toBe(false)
    }
  })

  it('does not show subsections that could hold credentials', () => {
    expect(
      describeSettings(['url.https://user:secret@example.com/.insteadof', 'filter.lfs.clean']),
    ).toEqual(['url.*.insteadof', 'filter.lfs.clean'])
  })
})

describe('git invocation', () => {
  it('is never found inside the opened folder or through a relative PATH entry', async () => {
    const base = await temporaryDirectory()
    const root = join(base, 'project')
    const installed = join(base, 'installed')
    await mkdir(root)
    await mkdir(installed)
    const name = process.platform === 'win32' ? 'git.exe' : 'git'
    await copyFile(process.execPath, join(root, name))
    await copyFile(process.execPath, join(installed, name))

    const PATH = ['.', '', root, `\\\\planeto.invalid\\share`, installed].join(';')
    expect(await findGit({ PATH }, root)).toBe(join(installed, name))
    expect(await findGit({ PATH: ['.', root].join(';') }, root)).toBeNull()
  })

  it('removes inherited GIT_ variables', () => {
    const env = gitEnvironment(
      { Git_Dir: 'x', GIT_CONFIG_COUNT: '1', ssh_askpass: 'x', KEEP: 'y' },
      join('C:', 'a', 'b'),
    )
    expect(env['Git_Dir']).toBeUndefined()
    expect(env['GIT_CONFIG_COUNT']).toBeUndefined()
    expect(env['ssh_askpass']).toBeUndefined()
    expect(env['KEEP']).toBe('y')
    expect(env['GIT_ALLOW_PROTOCOL']).toBe('none')
  })
})

/** The settings docs/PHASE4.md section 11 lists as not yet verified. */
describe('git hardening settings', () => {
  const run = async (fixture: Fixture, args: string[], cwd = fixture.root) => {
    const git = await findGit(process.env, fixture.root)
    if (git === null) throw new Error('no git')
    const env = gitEnvironment(process.env, fixture.root, {
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_CONFIG_GLOBAL: join(fixture.base, 'home', '.gitconfig'),
    })
    const hooks = join(fixture.base, 'user-data')
    return runGit(git, [...globalFlags(hooks), ...args], { cwd, env })
  }

  it('safe.bareRepository=explicit refuses a bare repository hidden in a folder', async () => {
    const fixture = await createFixture()
    fixture.git('init', '-q', '--bare', 'nested')
    const output = await run(fixture, ['rev-parse', '--git-dir'], join(fixture.root, 'nested'))
    expect(output.code).not.toBe(0)
    expect(output.stderr).toContain('safe.bareRepository')
  })

  it('GIT_ALLOW_PROTOCOL=none refuses every transport', async () => {
    const fixture = await committed({ 'a.txt': 'a\n' })
    const output = await run(fixture, ['ls-remote', `file://${slashes(fixture.root)}`])
    expect(output.code).not.toBe(0)
    expect(output.stderr).toMatch(/transport 'file' not allowed/)
  })

  it('GIT_NO_LAZY_FETCH does not fetch a missing object of a partial clone', async () => {
    const fixture = await committed({ 'a.txt': 'a\n' })
    fixture.git('config', 'uploadpack.allowFilter', 'true')
    const clone = join(fixture.base, 'clone')
    const url = `file://${slashes(fixture.root)}`
    fixture.git('clone', '-q', '--no-checkout', '--filter=blob:none', url, clone)
    const blob = fixture.git('rev-parse', 'HEAD:a.txt').trim()
    const marker = join(fixture.base, 'upload-ran')
    execFileSync(
      'git',
      ['config', 'remote.origin.uploadpack', `echo ran > '${slashes(marker)}'; git-upload-pack`],
      { cwd: clone },
    )
    const output = await run(fixture, ['cat-file', 'blob', blob], clone)
    expect(output.code).not.toBe(0)
    expect(await exists(marker)).toBe(false)
  })

  it('core.protectNTFS refuses a name that means .git on Windows', async () => {
    const fixture = await committed({ 'a.txt': 'a\n' })
    const blob = fixture.git('rev-parse', 'HEAD:a.txt').trim()
    const output = await run(fixture, [
      'update-index',
      '--add',
      '--cacheinfo',
      `100644,${blob},git~1/config`,
    ])
    expect(output.code).not.toBe(0)
  })

  it('stops a command that returns too much', async () => {
    const fixture = await committed({ 'a.txt': 'x'.repeat(100_000) })
    const git = await findGit(process.env, fixture.root)
    await expect(
      runGit(git ?? '', ['cat-file', 'blob', 'HEAD:a.txt'], {
        cwd: fixture.root,
        env: process.env,
        maxBytes: 1000,
      }),
    ).rejects.toMatchObject({ reason: 'overflow' })
  })
})
