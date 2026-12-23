import { lstat, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { closeFixtures, committed, createFixture, ready, type Fixture } from './git-helpers'
import { removeTemporaryDirectories } from './temp-directory'

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

afterEach(async () => {
  closeFixtures()
  await removeTemporaryDirectories()
})

const handlers = (fixture: Fixture) => fixture.domain.handlers
const id = 'workspace-1'
const read = (fixture: Fixture, path: string) => readFile(join(fixture.root, path), 'utf8')
const exists = (path: string) =>
  lstat(path).then(
    () => true,
    () => false,
  )

describe('git domain: state', () => {
  it('reports a folder without a repository and does not search parents', async () => {
    const fixture = await createFixture({ init: false })
    expect(await fixture.state()).toMatchObject({ state: 'unavailable', reason: 'no-repository' })
  })

  it('reports a .git file as unsupported', async () => {
    const fixture = await createFixture({ init: false })
    await fixture.write('.git', 'gitdir: ../elsewhere\n')
    expect(await fixture.state()).toMatchObject({ state: 'unavailable', reason: 'unsupported' })
  })

  it('lists changes of an unborn branch and makes the first commit', async () => {
    const fixture = await createFixture()
    await fixture.write('zażółć gęślą.txt', 'one\n')
    await fixture.write('-x', 'dash\n')
    await fixture.write('dir with space/a.txt', 'a\n')

    const first = await ready(fixture)
    expect(first.headCommit).toBeNull()
    expect(first.status.branch).toBe('main')
    expect(first.status.changes.map(({ path, kind }) => [path, kind]).sort()).toEqual(
      [
        ['-x', 'untracked'],
        ['dir with space/a.txt', 'untracked'],
        ['zażółć gęślą.txt', 'untracked'],
      ].sort(),
    )
    expect(await handlers(fixture)['git:get-log'](id, 10)).toEqual({ ok: true, value: [] })

    const paths = first.status.changes.map(({ path }) => path)
    expect(await handlers(fixture)['git:stage'](id, paths)).toMatchObject({ ok: true })
    // Unstaging before the first commit leaves the files alone.
    expect(await handlers(fixture)['git:unstage'](id, ['-x'])).toMatchObject({ ok: true })
    expect(await read(fixture, '-x')).toBe('dash\n')

    const commit = await handlers(fixture)['git:commit'](id, 'First\n\n# kept line')
    expect(commit).toMatchObject({
      ok: true,
      value: { subject: 'First', authorName: 'Test Person' },
    })
    expect(fixture.git('log', '-1', '--format=%B')).toContain('# kept line')
    expect((await ready(fixture)).status.changes).toEqual([
      { path: '-x', kind: 'untracked', staged: false },
    ])
  })

  it('reports renames, both halves of a partly staged file and a detached HEAD', async () => {
    const fixture = await committed({ 'old name.txt': 'same content\n'.repeat(5), 'b.txt': '1\n' })
    fixture.git('mv', 'old name.txt', 'new name.txt')
    await fixture.write('b.txt', '2\n')
    fixture.git('add', 'b.txt')
    await fixture.write('b.txt', '3\n')
    fixture.git('checkout', '-q', '--detach')

    const state = await ready(fixture)
    expect(state.status.branch).toBeNull()
    expect(state.status.changes).toEqual(
      expect.arrayContaining([
        { path: 'new name.txt', kind: 'renamed', staged: true, originalPath: 'old name.txt' },
        { path: 'b.txt', kind: 'modified', staged: true },
        { path: 'b.txt', kind: 'modified', staged: false },
      ]),
    )

    const renamed = await handlers(fixture)['git:get-diff'](id, 'new name.txt', true)
    expect(renamed).toMatchObject({ ok: true, value: { originalPath: 'old name.txt' } })
    const staged = await handlers(fixture)['git:get-diff'](id, 'b.txt', true)
    expect(staged).toMatchObject({ ok: true, value: { original: '1\n', modified: '2\n' } })
    const unstaged = await handlers(fixture)['git:get-diff'](id, 'b.txt', false)
    expect(unstaged).toMatchObject({ ok: true, value: { original: '2\n', modified: '3\n' } })

    const unstage = await handlers(fixture)['git:unstage'](id, ['old name.txt', 'new name.txt'])
    expect(unstage).toMatchObject({ ok: true })
    expect((await ready(fixture)).status.changes.filter((change) => change.staged)).toEqual([
      { path: 'b.txt', kind: 'modified', staged: true },
    ])
  })

  it('stages a selection that includes staged-only, deleted and tracked but ignored files', async () => {
    const fixture = await committed({ 'gone.txt': 'x\n', 'kept.log': '1\n', 'c.txt': '1\n' })
    await fixture.write('.gitignore', '*.log\n')
    await fixture.write('kept.log', '2\n')
    await rm(join(fixture.root, 'gone.txt'))
    await fixture.write('c.txt', '2\n')
    fixture.git('add', 'c.txt')

    const paths = ['gone.txt', 'kept.log', 'c.txt', '.gitignore']
    expect(await handlers(fixture)['git:stage'](id, paths)).toMatchObject({ ok: true })
    const changes = (await ready(fixture)).status.changes
    expect(changes).toHaveLength(4)
    expect(changes.every((change) => change.staged)).toBe(true)
  })

  it('refuses to stage a path that has no change', async () => {
    const fixture = await committed({ 'a.txt': 'a\n' })
    expect(await handlers(fixture)['git:stage'](id, ['a.txt'])).toMatchObject({
      ok: false,
      error: { code: 'NOT_FOUND' },
    })
  })

  it('answers for another folder with STALE_WORKSPACE', async () => {
    const fixture = await committed({ 'a.txt': 'a\n' })
    expect(await handlers(fixture)['git:get-state']('other')).toMatchObject({
      ok: false,
      error: { code: 'STALE_WORKSPACE' },
    })
  })
})

describe('git domain: diff', () => {
  it('returns LF text and null for a side without a file', async () => {
    const fixture = await committed({ 'a.txt': 'a\n' })
    await fixture.write('new.txt', '\uFEFFx\r\ny\r\n')
    await rm(join(fixture.root, 'a.txt'))
    expect(await handlers(fixture)['git:get-diff'](id, 'new.txt', false)).toMatchObject({
      ok: true,
      value: { original: null, modified: 'x\ny\n' },
    })
    expect(await handlers(fixture)['git:get-diff'](id, 'a.txt', false)).toMatchObject({
      ok: true,
      value: { original: 'a\n', modified: null },
    })
  })

  it('refuses binary and too large content', async () => {
    const fixture = await committed({ 'a.txt': 'a\n' })
    await fixture.write('bin.dat', Buffer.from([0, 1, 2, 0]))
    await fixture.write('big.txt', 'x'.repeat(5 * 1024 * 1024 + 1))
    expect(await handlers(fixture)['git:get-diff'](id, 'bin.dat', false)).toMatchObject({
      error: { code: 'UNSUPPORTED_CONTENT' },
    })
    fixture.git('add', '-A')
    expect(await handlers(fixture)['git:get-diff'](id, 'big.txt', true)).toMatchObject({
      error: { code: 'TOO_LARGE' },
    })
  })
})

describe('git domain: discard', () => {
  it('restores tracked files and moves untracked ones to the Recycle Bin after asking', async () => {
    const fixture = await committed({ 'a.txt': 'a\n' })
    await fixture.write('a.txt', 'changed\n')
    await fixture.write('new.txt', 'new\n')

    fixture.answer = 1
    expect(await handlers(fixture)['git:discard'](id, ['a.txt', 'new.txt'])).toMatchObject({
      error: { code: 'CANCELLED' },
    })
    expect(await read(fixture, 'a.txt')).toBe('changed\n')

    fixture.answer = 0
    expect(await handlers(fixture)['git:discard'](id, ['a.txt', 'new.txt'])).toMatchObject({
      ok: true,
    })
    expect(await read(fixture, 'a.txt')).toBe('a\n')
    expect(fixture.trashed).toEqual(['new.txt'])
    expect(fixture.dialogs).toHaveLength(2)
  })

  it('does not delete untracked files in a folder that replaced a tracked file', async () => {
    const fixture = await committed({ 'a.txt': 'a\n' })
    await rm(join(fixture.root, 'a.txt'))
    await fixture.write('a.txt/precious.txt', 'keep\n')
    expect(await handlers(fixture)['git:discard'](id, ['a.txt'])).toMatchObject({
      error: { code: 'NOT_AVAILABLE' },
    })
    expect(await read(fixture, 'a.txt/precious.txt')).toBe('keep\n')
  })

  it('does not truncate a file added with --intent-to-add', async () => {
    const fixture = await committed({ 'a.txt': 'a\n' })
    await fixture.write('later.txt', 'work\n')
    fixture.git('add', '-N', 'later.txt')
    expect(await handlers(fixture)['git:discard'](id, ['later.txt'])).toMatchObject({
      error: { code: 'NOT_AVAILABLE' },
    })
    expect(await read(fixture, 'later.txt')).toBe('work\n')
  })

  it('stops when the file changed its kind while the question was open', async () => {
    const fixture = await committed({ 'a.txt': 'a\n' })
    await fixture.write('new.txt', 'new\n')
    fixture.onDialog = async () => {
      fixture.git('add', 'new.txt')
      await fixture.write('new.txt', 'newer\n')
    }
    expect(await handlers(fixture)['git:discard'](id, ['new.txt'])).toMatchObject({
      error: { code: 'NOT_FOUND' },
    })
    expect(await read(fixture, 'new.txt')).toBe('newer\n')
  })
})

describe('git domain: commit and branches', () => {
  it('needs an identity and something staged', async () => {
    const fixture = await createFixture({ identity: false })
    await fixture.write('a.txt', 'a\n')
    expect(await handlers(fixture)['git:commit'](id, 'x')).toMatchObject({
      error: { code: 'NOT_AVAILABLE', message: 'Nothing is staged.' },
    })
    await handlers(fixture)['git:stage'](id, ['a.txt'])
    const result = await handlers(fixture)['git:commit'](id, 'x')
    expect(result).toMatchObject({ error: { code: 'NOT_AVAILABLE' } })
    expect(result.ok ? '' : result.error.message).toContain('git config --global user.name')
  })

  it('reports a merge with conflicts and refuses to commit', async () => {
    const fixture = await committed({ 'a.txt': 'base\n' })
    fixture.git('switch', '-q', '-c', 'other')
    await fixture.write('a.txt', 'theirs\n')
    fixture.git('commit', '-q', '-am', 'theirs')
    fixture.git('switch', '-q', 'main')
    await fixture.write('a.txt', 'ours\n')
    fixture.git('commit', '-q', '-am', 'ours')
    expect(() => fixture.git('merge', 'other')).toThrow()

    const state = await ready(fixture)
    expect(state.pendingOperation).toBe('merge')
    expect(state.status.changes).toEqual([{ path: 'a.txt', kind: 'conflicted', staged: false }])
    expect(await handlers(fixture)['git:commit'](id, 'x')).toMatchObject({
      error: { code: 'NOT_AVAILABLE' },
    })
    expect(await handlers(fixture)['git:discard'](id, ['a.txt'])).toMatchObject({
      error: { code: 'NOT_AVAILABLE' },
    })
    const diff = await handlers(fixture)['git:get-diff'](id, 'a.txt', false)
    expect(diff).toMatchObject({ ok: true, value: { original: 'ours\n' } })
  })

  it('creates and switches branches, also before the first commit', async () => {
    const unborn = await createFixture()
    expect(await handlers(unborn)['git:create-branch'](id, 'work')).toMatchObject({ ok: true })
    expect((await ready(unborn)).status.branch).toBe('work')
    unborn.close()

    const fixture = await committed({ 'a.txt': 'a\n' })
    expect(await handlers(fixture)['git:create-branch'](id, 'feature/ą')).toMatchObject({
      ok: true,
    })
    expect(await handlers(fixture)['git:create-branch'](id, 'main')).toMatchObject({
      error: { code: 'ALREADY_EXISTS' },
    })
    expect(await handlers(fixture)['git:create-branch'](id, '-x')).toMatchObject({
      error: { code: 'INVALID_ARGUMENT' },
    })
    expect(await handlers(fixture)['git:switch-branch'](id, 'nope')).toMatchObject({
      error: { code: 'NOT_FOUND' },
    })
    expect(await handlers(fixture)['git:switch-branch'](id, 'main')).toMatchObject({ ok: true })
    const branches = await handlers(fixture)['git:list-branches'](id)
    expect(branches).toEqual({
      ok: true,
      value: [
        { name: 'feature/ą', isCurrent: false, upstream: null },
        { name: 'main', isCurrent: true, upstream: null },
      ],
    })
  })

  it('keeps local changes that a switch would overwrite, without paths in the message', async () => {
    const fixture = await committed({ 'a.txt': 'a\n' })
    fixture.git('switch', '-q', '-c', 'other')
    await fixture.write('a.txt', 'b\n')
    fixture.git('commit', '-q', '-am', 'b')
    fixture.git('switch', '-q', 'main')
    await fixture.write('a.txt', 'local\n')
    const result = await handlers(fixture)['git:switch-branch'](id, 'other')
    expect(result).toMatchObject({ error: { code: 'IO_ERROR' } })
    expect(JSON.stringify(result)).not.toContain('project')
    expect(await read(fixture, 'a.txt')).toBe('local\n')
  })

  it('does not run hooks, from the repository or configured globally', async () => {
    const fixture = await committed({ 'a.txt': 'a\n' })
    const marker = join(fixture.base, 'hook-ran')
    const script = `#!/bin/sh\necho ran > "${marker.replaceAll('\\', '/')}"\nexit 1\n`
    for (const hook of ['pre-commit', 'prepare-commit-msg', 'post-commit', 'post-checkout']) {
      await fixture.write(`.git/hooks/${hook}`, script)
    }
    await fixture.write('a.txt', 'b\n')
    await handlers(fixture)['git:stage'](id, ['a.txt'])
    expect(await handlers(fixture)['git:commit'](id, 'x')).toMatchObject({ ok: true })
    expect(await handlers(fixture)['git:create-branch'](id, 'n')).toMatchObject({ ok: true })
    expect(await exists(marker)).toBe(false)
  })
})

describe('git domain: notifications', () => {
  it('reports changes made outside the IDE and stays quiet after closing', async () => {
    const fixture = await committed({ 'a.txt': 'a\n' })
    await ready(fixture)
    fixture.events.length = 0
    fixture.git('switch', '-q', '-c', 'outside')
    await vi.waitFor(() =>
      expect(fixture.events).toContainEqual({
        channel: 'git:changed',
        payload: { workspaceId: id },
      }),
    )

    fixture.events.length = 0
    fixture.domain.onFilesChanged?.({ type: 'changed', workspaceId: id, paths: ['a.txt'] })
    fixture.close()
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(fixture.events).toEqual([])
  })
})

describe('git domain: validators', () => {
  it('accepts only well formed arguments', async () => {
    const { validators } = (await createFixture({ init: false })).domain
    expect(validators['git:stage']([id, ['a']])).toBe(true)
    expect(validators['git:stage']([id, []])).toBe(false)
    expect(validators['git:stage']([id, ['../a']])).toBe(false)
    expect(validators['git:stage']([id, ['.git/config']])).toBe(false)
    expect(validators['git:get-diff']([id, 'a', 'yes'])).toBe(false)
    expect(validators['git:commit']([id, '  '])).toBe(false)
    expect(validators['git:commit']([id, 'a\0b'])).toBe(false)
    expect(validators['git:get-log']([id, 201])).toBe(false)
    expect(validators['git:get-state']([id, 'extra'])).toBe(false)
  })
})
