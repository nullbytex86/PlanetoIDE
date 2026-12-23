import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { createUpdateStore, isPreferencesPatch } from '../../../src/main/updates/persistence'
import {
  createRecovery,
  RollbackRefused,
  updaterCacheDirectory,
} from '../../../src/main/updates/recovery'
import { publishedInstallerHashes } from '../../../src/main/updates/release-manifest'
import {
  changelogSection,
  classifyUpdateError,
  compareVersions,
  releaseHistory,
  releaseNoteLines,
} from '../../../src/main/updates/support'
import { DEFAULT_UPDATE_PREFERENCES } from '../../../src/shared/updates'
import { removeTemporaryDirectories, temporaryDirectory } from './temp-directory'

afterAll(removeTemporaryDirectories)

describe('versions', () => {
  it.each([
    ['0.2.1', '0.2.0'],
    ['0.10.0', '0.9.9'],
    ['1.0.0', '1.0.0-beta.2'],
    ['1.0.0-beta.10', '1.0.0-beta.2'],
    ['v1.0.1', '1.0.0+build'],
  ])('orders %s after %s', (newer, older) => {
    expect(compareVersions(newer, older)).toBeGreaterThan(0)
    expect(compareVersions(older, newer)).toBeLessThan(0)
  })
})

describe('release notes', () => {
  it('turns HTML into plain lines, so that no markup reaches the window', () => {
    const lines = releaseNoteLines(
      '<h2>Fixed</h2><ul><li>A &amp; B <script>x()</script></li></ul><p><b>Done</b></p>',
    )
    expect(lines).toEqual([
      { kind: 'heading', text: 'Fixed' },
      { kind: 'item', text: 'A & B x()' },
      { kind: 'text', text: 'Done' },
    ])
  })

  it('reads one section of the changelog', () => {
    const changelog = '## [0.3.0] - x\n- later\n## [0.2.0] - y\n### Added\n- `planeto` command\n'
    expect(changelogSection(changelog, '0.2.0')).toEqual([
      { kind: 'heading', text: 'Added' },
      { kind: 'item', text: 'planeto command' },
    ])
    expect(changelogSection(changelog, '0.1.0')).toEqual([])
  })
})

describe('errors', () => {
  it.each([
    ['net::ERR_INTERNET_DISCONNECTED', 'check', 'offline'],
    ['net::ERR_INTERNET_DISCONNECTED', 'download', 'download-interrupted'],
    ['ERR_UPDATER_CHANNEL_FILE_NOT_FOUND', 'check', 'not-published'],
    ['HttpError: 503', 'check', 'github-unavailable'],
    ['ECONNRESET', 'download', 'download-interrupted'],
    ['net::ERR_CONTENT_LENGTH_MISMATCH', 'download', 'download-interrupted'],
    ['ERR_CHECKSUM_MISMATCH', 'download', 'corrupted'],
    ['ERR_UPDATER_INVALID_SIGNATURE', 'download', 'signature'],
    ['something else', 'check', 'unknown'],
  ] as const)('%s during %s is %s', (message, during, code) => {
    expect(classifyUpdateError(new Error(message), during)).toBe(code)
  })
})

describe('the update state file', () => {
  it('survives damage and rejects preferences of the wrong shape', async () => {
    const path = join(await temporaryDirectory(), 'updates.json')
    const store = createUpdateStore(path)
    expect(store.read().preferences).toEqual(DEFAULT_UPDATE_PREFERENCES)
    await writeFile(path, '{ broken')
    expect(store.read().history).toEqual([])
    await writeFile(path, JSON.stringify({ preferences: { channel: 'nightly' } }))
    expect(store.read().preferences).toEqual(DEFAULT_UPDATE_PREFERENCES)
  })

  it('takes no setting that would name another source of updates', () => {
    expect(isPreferencesPatch({ repo: 'someone/else' })).toBe(false)
    expect(isPreferencesPatch({ url: 'https://example.com' })).toBe(false)
    expect(isPreferencesPatch({ autoDownload: true, channel: 'beta' })).toBe(true)
  })
})

const sha512 = (text: string): string => createHash('sha512').update(text).digest('base64')

describe('the published installer', () => {
  const manifest = 'version: 1.0.0\nfiles:\n  - url: a.exe\n    sha512: AAAA==\nsha512: AAAA==\n'

  it('is read from the release of the fixed repository', async () => {
    const asked: string[] = []
    const hashes = await publishedInstallerHashes('1.0.0', (url) => {
      asked.push(url)
      return Promise.resolve(new Response(manifest))
    })
    expect(hashes).toEqual(['AAAA==', 'AAAA=='])
    expect(asked).toEqual([
      'https://github.com/nullbytex86/PlanetoIDE/releases/download/v1.0.0/latest.yml',
    ])
  })

  it('is not taken from a manifest of another version, or without a release', async () => {
    const reply = (status: number, body = '') =>
      publishedInstallerHashes('2.0.0', () => Promise.resolve(new Response(body, { status })))
    await expect(reply(200, manifest)).resolves.toEqual([])
    await expect(reply(404)).rejects.toThrow()
    await expect(reply(500)).rejects.toThrow()
    await expect(
      publishedInstallerHashes('../1.0.0', () => Promise.resolve(new Response(manifest))),
    ).rejects.toThrow()
  })
})

describe('recovery', () => {
  it('keeps the running installer and counts launches of the new version', async () => {
    const userData = await temporaryDirectory()
    const cache = join(userData, 'cache')
    await mkdir(cache)
    await writeFile(join(cache, 'installer.exe'), 'old installer')
    const recovery = createRecovery(userData)

    expect(recovery.prepare('1.0.0', '1.1.0', cache)).toBe(true)
    expect(await readFile(recovery.installerPath, 'utf8')).toBe('old installer')
    expect(recovery.countLaunch('1.0.0')).toBeNull()
    expect(recovery.countLaunch('1.1.0')?.launches).toBe(1)
    expect(recovery.countLaunch('1.1.0')?.launches).toBe(2)
    recovery.clear()
    expect(recovery.pending()).toBeNull()
  })

  it('never lets an older installer pose as the current one', async () => {
    const userData = await temporaryDirectory()
    const cache = join(userData, 'cache')
    await mkdir(cache)
    await writeFile(join(cache, 'installer.exe'), 'x')
    const recovery = createRecovery(userData)
    recovery.prepare('1.0.0', '1.1.0', cache)
    expect(recovery.prepare('1.1.0', '1.2.0', join(userData, 'empty'))).toBe(false)
    expect(recovery.canRollBack()).toBe(false)
  })

  it('keeps offering the rollback when the previous installer cannot be started', async () => {
    const userData = await temporaryDirectory()
    const cache = join(userData, 'cache')
    await mkdir(cache)
    await writeFile(join(cache, 'installer.exe'), 'not a program')
    const recovery = createRecovery(userData)
    recovery.prepare('1.0.0', '1.1.0', cache)
    const pending = { from: '1.0.0', to: '1.1.0', launches: 3 }
    const published = () => Promise.resolve([sha512('not a program')])
    const failure = await recovery.rollBack(pending, published).catch((error: unknown) => error)
    // It passed verification; only starting it failed.
    expect(failure).toBeInstanceOf(Error)
    expect(failure).not.toBeInstanceOf(RollbackRefused)
    expect(recovery.pending()).not.toBeNull()
    expect(recovery.takeRolledBack()).toBeNull()
  })

  it.each([
    ['was replaced', 'changed', 'evil', () => Promise.resolve([sha512('evil')])],
    ['is not the released one', 'not-genuine', null, () => Promise.resolve([sha512('other')])],
    ['cannot be checked', 'unverified', null, () => Promise.reject(new Error('offline'))],
  ] as const)(
    'does not run an installer that %s',
    async (_case, reason, replacement, published) => {
      const userData = await temporaryDirectory()
      const cache = join(userData, 'cache')
      await mkdir(cache)
      await writeFile(join(cache, 'installer.exe'), 'old installer')
      const recovery = createRecovery(userData)
      recovery.prepare('1.0.0', '1.1.0', cache)
      if (replacement !== null) await writeFile(recovery.installerPath, replacement)
      const pending = { from: '1.0.0', to: '1.1.0', launches: 3 }

      await expect(recovery.rollBack(pending, published)).rejects.toMatchObject({ reason })
      expect(recovery.pending()).not.toBeNull()
    },
  )

  it('reads the cache folder name of the installed app', async () => {
    const resources = await temporaryDirectory()
    expect(updaterCacheDirectory(resources, 'L')).toBe(join('L', 'planetoide-updater'))
    await writeFile(join(resources, 'app-update.yml'), "updaterCacheDirName: 'other'\r\n")
    expect(updaterCacheDirectory(resources, 'L')).toBe(join('L', 'other'))
  })
})

describe('release history', () => {
  it('lists every version of the changelog with its date and notes', () => {
    const changelog =
      '# Changelog\n\n## [Unreleased]\n\n## [0.2.0] - 2026-12-23\n\n### Fixed\n\n- One\n\n## [0.1.0]\n\nFirst.\n'
    expect(releaseHistory(changelog)).toEqual([
      {
        version: '0.2.0',
        date: '2026-12-23',
        notes: [
          { kind: 'heading', text: 'Fixed' },
          { kind: 'item', text: 'One' },
        ],
      },
      { version: '0.1.0', date: null, notes: [{ kind: 'text', text: 'First.' }] },
    ])
  })

  it('keeps a character reference that is out of range instead of failing', () => {
    expect(releaseNoteLines('- a &#9999999999; b')).toEqual([
      { kind: 'item', text: 'a &#9999999999; b' },
    ])
  })
})

describe('release note parsing', () => {
  it('joins wrapped bullets and keeps placeholders in angle brackets', () => {
    const lines = releaseNoteLines(
      '### Added\n\n- Installer `Setup-<version>.exe`: per user,\n  with a shortcut.\n- Second.\n',
    )
    expect(lines).toEqual([
      { kind: 'heading', text: 'Added' },
      { kind: 'item', text: 'Installer Setup-<version>.exe: per user, with a shortcut.' },
      { kind: 'item', text: 'Second.' },
    ])
  })

  it('reports a proxy that cannot be reached as being offline', () => {
    const error = new Error('net::ERR_PROXY_CONNECTION_FAILED')
    expect(classifyUpdateError(error, 'check')).toBe('offline')
  })
})
