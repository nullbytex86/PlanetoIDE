import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createUpdatesDomain } from '../../../src/main/updates'
import { applyStagedBuild, backupPath, stageBuild } from '../../../src/main/updates/staged-build'
import { UPDATES_INVOKE } from '../../../src/shared/updates'
import { removeTemporaryDirectories, temporaryDirectory } from './temp-directory'

const mocks = vi.hoisted(() => ({
  appPath: '',
  /** Every child process; the build and `git log` are told apart by their arguments. */
  execFile: vi.fn(),
}))

vi.mock('electron', () => ({
  app: { getVersion: () => '0.1.0', getAppPath: () => mocks.appPath },
  shell: {},
}))
vi.mock('node:child_process', () => ({
  execFile: (
    file: string,
    args: string[],
    _options: unknown,
    done: (error: Error | null, result: { stdout: string; stderr: string }) => void,
  ) => {
    try {
      mocks.execFile(file, args)
      done(null, { stdout: '', stderr: '' })
    } catch (error) {
      done(error as Error, { stdout: '', stderr: '' })
    }
  },
}))

afterAll(removeTemporaryDirectories)

async function writeBuild(out: string, label: string): Promise<void> {
  for (const file of ['main/index.js', 'preload/index.cjs', 'renderer/index.html']) {
    await mkdir(join(out, file, '..'), { recursive: true })
    await writeFile(join(out, file), label)
  }
}

const entry = (out: string) => readFile(join(out, 'main', 'index.js'), 'utf8')

describe('staged build', () => {
  it('leaves the running build alone until it is applied, and keeps a backup', async () => {
    const root = await temporaryDirectory()
    const source = join(root, 'source')
    const target = join(root, 'app-out')
    await writeBuild(source, 'new')
    await writeBuild(target, 'old')

    await stageBuild(source, target)
    expect(await entry(target)).toBe('old')

    applyStagedBuild(target)
    expect(await entry(target)).toBe('new')
    expect(await entry(backupPath(target))).toBe('old')
  })

  it('rejects an incomplete build', async () => {
    const root = await temporaryDirectory()
    const source = join(root, 'source')
    const target = join(root, 'app-out')
    await mkdir(join(source, 'main'), { recursive: true })
    await writeFile(join(source, 'main', 'index.js'), 'half')
    await writeBuild(target, 'old')

    await expect(stageBuild(source, target)).rejects.toThrow('niekompletny')
    expect(() => applyStagedBuild(target)).toThrow()
    expect(await entry(target)).toBe('old')
  })
})

describe('self-update', () => {
  let target: string
  let repo: string
  const confirm = vi.fn()
  const requestRestart = vi.fn()

  beforeEach(async () => {
    vi.unstubAllEnvs()
    vi.stubEnv('PORTABLE_EXECUTABLE_FILE', '')
    mocks.execFile.mockReset()
    // No test may reach the real GitHub API.
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 404 })))
    confirm.mockReset().mockResolvedValue(0)

    mocks.appPath = await temporaryDirectory()
    target = join(mocks.appPath, 'out')
    await writeBuild(target, 'old')
    repo = await temporaryDirectory()
    await writeFile(join(repo, 'package.json'), JSON.stringify({ name: 'planetoide' }))
    await writeBuild(join(repo, 'out'), 'new')
  })

  async function open() {
    const domain = createUpdatesDomain(
      { emit: vi.fn(), confirm, getWorkspace: () => null, trash: vi.fn() },
      await temporaryDirectory(),
      { requestRestart },
    )
    domain.onWorkspaceOpened?.({ root: repo } as never)
    await vi.waitFor(async () => {
      const result = await domain.handlers[UPDATES_INVOKE.getState]()
      expect(result.ok && result.value.isSelfProject).toBe(true)
    })
    return domain
  }

  it('does not touch the app on open or on "check"', async () => {
    const domain = await open()
    await domain.handlers[UPDATES_INVOKE.check]()
    domain.applyPendingUpdate()
    expect(await entry(target)).toBe('old')
    expect(mocks.execFile).not.toHaveBeenCalled()
  })

  it('does nothing without a confirmation', async () => {
    confirm.mockResolvedValue(1)
    const domain = await open()
    await domain.handlers[UPDATES_INVOKE.rebuildLocal]()
    domain.applyPendingUpdate()
    expect(mocks.execFile).not.toHaveBeenCalled()
    expect(await entry(target)).toBe('old')
  })

  it('applies a confirmed build only on quit', async () => {
    const domain = await open()
    const result = await domain.handlers[UPDATES_INVOKE.rebuildLocal]()
    expect(result.ok && result.value.pendingRestart).toBe(true)
    expect(await entry(target)).toBe('old')
    domain.applyPendingUpdate()
    expect(await entry(target)).toBe('new')
  })

  it('keeps the old build when the build fails', async () => {
    mocks.execFile.mockImplementation(() => {
      throw new Error('vite failed')
    })
    const domain = await open()
    const result = await domain.handlers[UPDATES_INVOKE.rebuildLocal]()
    expect(result.ok).toBe(false)
    domain.applyPendingUpdate()
    expect(await entry(target)).toBe('old')
  })

  it('is off in the portable build', async () => {
    vi.stubEnv('PORTABLE_EXECUTABLE_FILE', 'PlanetoIDE-portable.exe')
    const domain = await open()
    const result = await domain.handlers[UPDATES_INVOKE.rebuildLocal]()
    expect(result.ok).toBe(false)
    expect(confirm).not.toHaveBeenCalled()
  })
})
