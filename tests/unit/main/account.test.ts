import { execFileSync } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { nextVersion } from '@shared/account'
import { credentialPassword, isAvatarDataUrl, isGitHubUser } from '../../../src/main/account/github'
import {
  createReleaser,
  withLockVersion,
  withPackageVersion,
  withReleasedChangelog,
} from '../../../src/main/account/publish'
import { findGit } from '../../../src/main/git/exec'
import { removeTemporaryDirectories, temporaryDirectory } from './temp-directory'

afterEach(removeTemporaryDirectories)

const NOREPLY = '1+tester@users.noreply.github.com'
const CHANGELOG =
  '# Changelog\n\n## [Unreleased]\n\n### Added\n\n- New.\n\n## [0.2.3] - 2026-01-01\n'

describe('the GitHub sign-in', () => {
  it('reads the token from the answer of the credential helper', () => {
    expect(credentialPassword('protocol=https\r\nusername=a\r\npassword=gho_a=b\r\n')).toBe(
      'gho_a=b',
    )
    expect(credentialPassword('protocol=https\npassword=\n')).toBeNull()
    expect(credentialPassword('')).toBeNull()
  })

  it('accepts only a complete saved account', () => {
    const validAvatar = 'data:image/png;base64,iVBORw0KGgo='
    expect(isGitHubUser({ id: 1, login: 'some-one', name: null })).toBe(true)
    expect(isGitHubUser({ id: 1, login: 'some-one', name: 'One', avatarUrl: validAvatar })).toBe(
      true,
    )
    expect(isGitHubUser({ id: 1, login: 'some-one', name: null, avatarUrl: null })).toBe(true)
    expect(
      isGitHubUser({ id: 1, login: 'some-one', name: null, avatarUrl: 'https://evil.test/a.png' }),
    ).toBe(false)
    expect(isGitHubUser({ id: '1', login: 'someone', name: null })).toBe(false)
    expect(isGitHubUser({ id: 1, login: 'a\nhost=evil', name: null })).toBe(false)
    expect(isAvatarDataUrl(validAvatar)).toBe(true)
    expect(isAvatarDataUrl('data:image/svg+xml;base64,PHN2Zz4=')).toBe(false)
  })
})

describe('the files of a release', () => {
  it('counts the next version', () => {
    expect(nextVersion('0.2.3', 'patch')).toBe('0.2.4')
    expect(nextVersion('0.2.3', 'minor')).toBe('0.3.0')
    expect(nextVersion('0.2.3', 'major')).toBe('1.0.0')
    expect(nextVersion('0.3.0-beta.1', 'patch')).toBe('0.3.0')
    expect(nextVersion('latest', 'patch')).toBeNull()
  })

  it('writes the version to the real package files', async () => {
    const manifest = withPackageVersion('9.8.7')(await readFile('package.json', 'utf8'))
    expect(JSON.parse(manifest)).toMatchObject({ version: '9.8.7' })

    const original = await readFile('package-lock.json', 'utf8')
    const lock = withLockVersion('9.8.7')(original)
    const parsed = JSON.parse(lock) as { packages: Record<string, unknown> }
    expect(parsed).toMatchObject({ version: '9.8.7' })
    expect(parsed.packages['']).toMatchObject({ version: '9.8.7' })
    const before = original.split('\n')
    expect(lock.split('\n').filter((line, index) => line !== before[index])).toHaveLength(2)
  })

  it('moves the unreleased changes under the new version', () => {
    const edit = withReleasedChangelog('0.2.4', '2026-02-03')
    const released = edit(CHANGELOG)
    expect(released).toContain('## [Unreleased]\n\n## [0.2.4] - 2026-02-03\n\n### Added\n\n- New.')
    // The section is empty now, so there is nothing to release again.
    expect(() => edit(released)).toThrow('[Unreleased]')
    expect(edit(CHANGELOG.replaceAll('\n', '\r\n'))).toContain('[Unreleased]\r\n\r\n## [0.2.4]')
  })
})

describe('publishing', { timeout: 60_000 }, () => {
  async function repositories() {
    const git = await findGit(process.env, join(process.cwd(), 'nowhere'))
    if (git === null) throw new Error('git is needed for this test')
    const repository = await temporaryDirectory()
    const root = await temporaryDirectory()
    const run = (cwd: string, ...args: string[]) =>
      execFileSync(git, args, { cwd, encoding: 'utf8', stdio: 'pipe' }).trim()
    run(repository, 'init', '--bare', '--quiet')
    run(root, 'init', '--quiet', '-b', 'work')
    run(root, 'config', 'user.name', 'Tester')
    run(root, 'config', 'user.email', NOREPLY)
    run(root, 'config', 'core.autocrlf', 'false')
    const write = (name: string, text: string) => writeFile(join(root, name), text)
    await write('package.json', '{\n  "name": "planetoide",\n  "version": "0.2.3"\n}\n')
    await write(
      'package-lock.json',
      '{\n  "name": "planetoide",\n  "version": "0.2.3",\n  "packages": {\n    "": {\n      "name": "planetoide",\n      "version": "0.2.3"\n    }\n  }\n}\n',
    )
    await write('CHANGELOG.md', CHANGELOG)
    await write('CHANGELOG.pl.md', CHANGELOG)
    run(root, 'add', '--all')
    run(root, 'commit', '--quiet', '-m', 'start')
    run(root, 'push', '--quiet', repository, 'HEAD:refs/heads/main')
    const releaser = createReleaser({ git, root, repository, login: 'tester', protocol: 'file' })
    return { repository, root, run, write, releaser }
  }

  it('sends one commit with the changes, the version and the tag', async () => {
    const { repository, root, run, write, releaser } = await repositories()
    await write('new.txt', 'new\n')
    const plan = await releaser.plan('patch')
    expect(plan).toMatchObject({ version: '0.2.4', changes: ['A\tnew.txt'], unpublishedCommits: 0 })
    // Planning leaves the folder alone.
    expect(run(root, 'status', '--porcelain')).toBe('?? new.txt')

    expect(await releaser.publish(plan)).toEqual({ adopted: true })
    const commit = run(root, 'rev-parse', 'HEAD')
    expect(run(repository, 'rev-parse', 'refs/heads/main')).toBe(commit)
    expect(run(repository, 'rev-parse', 'refs/tags/v0.2.4')).toBe(commit)
    expect(run(repository, 'show', 'main:new.txt')).toBe('new')
    expect(run(repository, 'show', 'main:package.json')).toContain('"version": "0.2.4"')
    expect(run(root, 'symbolic-ref', '--short', 'HEAD')).toBe('work')
    expect(run(root, 'status', '--porcelain')).toBe('')
  })

  it('publishes nothing when the folder changed after the question', async () => {
    const { repository, run, write, releaser } = await repositories()
    const plan = await releaser.plan('minor')
    await write('late.txt', 'late\n')
    await expect(releaser.publish(plan)).rejects.toThrow('Files changed')
    expect(run(repository, 'tag')).toBe('')
  })

  it('keeps the folder as it was when GitHub refuses the release', async () => {
    const { repository, root, run, releaser } = await repositories()
    const plan = await releaser.plan('patch')
    run(repository, 'tag', 'v0.2.4', 'main')
    await expect(releaser.publish(plan)).rejects.toThrow('Git:')
    expect(run(repository, 'rev-parse', 'main')).toBe(plan.head)
    expect(run(root, 'rev-parse', 'HEAD')).toBe(plan.head)
    expect(run(root, 'status', '--porcelain')).toBe('')
  })

  it('refuses a private address and history that GitHub does not know', async () => {
    const { root, run, releaser } = await repositories()
    run(root, 'config', 'user.email', 'someone@example.com')
    await expect(releaser.plan('patch')).rejects.toThrow('private e-mail')
    run(root, 'config', 'user.email', NOREPLY)
    run(root, 'checkout', '--quiet', '--orphan', 'other')
    run(root, 'commit', '--quiet', '-m', 'other history')
    await expect(releaser.plan('patch')).rejects.toThrow('GitHub has commits')
  })
})
