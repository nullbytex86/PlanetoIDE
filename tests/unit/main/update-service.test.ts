import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createUpdateStore } from '../../../src/main/updates/persistence'
import { createRecovery } from '../../../src/main/updates/recovery'
import {
  CHECK_INTERVAL_MS,
  createUpdateService,
  STARTUP_CHECK_DELAY_MS,
  type FoundRelease,
  type UpdaterPort,
} from '../../../src/main/updates/service'
import { removeTemporaryDirectories, temporaryDirectory } from './temp-directory'

afterAll(removeTemporaryDirectories)
beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const release = (version: string): FoundRelease => ({
  version,
  releaseDate: '2026-12-01T00:00:00.000Z',
  sizeBytes: 100,
  notes: '- Something new',
})

function fakeUpdater(found: FoundRelease | null = release('1.1.0')) {
  return {
    setPrereleases: vi.fn<UpdaterPort['setPrereleases']>(),
    check: vi.fn<UpdaterPort['check']>(() => Promise.resolve(found)),
    download: vi.fn<UpdaterPort['download']>(() => Promise.resolve()),
    install: vi.fn<UpdaterPort['install']>(),
  }
}

async function setup(
  updater = fakeUpdater(),
  { currentVersion = '1.0.0', hadEarlierVersion = false, directory = '' } = {},
) {
  const userData = directory || (await temporaryDirectory())
  const requestQuit = vi.fn()
  const service = createUpdateService({
    currentVersion,
    updater,
    store: createUpdateStore(join(userData, 'updates.json')),
    recovery: createRecovery(userData),
    cacheDirectory: join(userData, 'cache'),
    localNotes: () => [{ kind: 'item', text: 'from the changelog' }],
    hadEarlierVersion,
    emit: () => undefined,
    requestQuit,
  })
  return { service, updater, requestQuit, userData }
}

describe('checking', () => {
  it('offers a newer version', async () => {
    const { service } = await setup()
    await service.check()
    expect(service.getState()).toMatchObject({
      phase: 'available',
      release: { version: '1.1.0', notes: [{ kind: 'item', text: 'Something new' }] },
    })
    expect(service.getState().lastCheckedAt).not.toBeNull()
  })

  it.each(['1.0.0', '0.9.0', '1.0.0-beta.1'])('never offers %s over 1.0.0', async (version) => {
    const { service } = await setup(fakeUpdater(release(version)))
    await service.check()
    expect(service.getState()).toMatchObject({ phase: 'up-to-date', release: null })
  })

  it('leaves the download to the user where the app cannot replace itself', async () => {
    const updater = { ...fakeUpdater(), manual: true }
    const { service } = await setup(updater)
    service.setPreferences({ autoDownload: true })
    await service.check()
    await service.download()
    expect(service.getState()).toMatchObject({ phase: 'available', manual: true })
    expect(updater.download).not.toHaveBeenCalled()
  })

  it('reports being offline and succeeds when tried again', async () => {
    const updater = fakeUpdater()
    updater.check.mockRejectedValueOnce(new Error('net::ERR_INTERNET_DISCONNECTED'))
    const { service } = await setup(updater)
    await service.check()
    expect(service.getState()).toMatchObject({ phase: 'error', error: { code: 'offline' } })
    await service.check()
    expect(service.getState()).toMatchObject({ phase: 'available', error: null })
  })

  it('checks after start-up and then every four hours', async () => {
    const { service, updater } = await setup(fakeUpdater(null))
    vi.useFakeTimers()
    service.start()
    await vi.advanceTimersByTimeAsync(STARTUP_CHECK_DELAY_MS)
    expect(updater.check).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(CHECK_INTERVAL_MS)
    expect(updater.check).toHaveBeenCalledTimes(2)
    service.setPreferences({ autoCheck: false })
    await vi.advanceTimersByTimeAsync(CHECK_INTERVAL_MS)
    expect(updater.check).toHaveBeenCalledTimes(2)
    service.stop()
  })

  it('asks again when the channel changes during a check', async () => {
    const updater = fakeUpdater(release('1.1.0'))
    let answer: (found: FoundRelease) => void = () => undefined
    updater.check.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)))
    const { service } = await setup(updater)
    const checked = service.check()
    service.setPreferences({ channel: 'beta' })
    answer(release('9.0.0'))
    await checked
    expect(updater.check).toHaveBeenCalledTimes(2)
    expect(updater.setPrereleases).toHaveBeenLastCalledWith(true)
    expect(service.getState().release?.version).toBe('1.1.0')
  })

  it('does not install a beta downloaded while the channel was being left', async () => {
    const updater = fakeUpdater(release('1.2.0-beta.1'))
    let finish: () => void = () => undefined
    updater.download.mockImplementationOnce(
      () => new Promise<void>((resolve) => (finish = resolve)),
    )
    const { service } = await setup(updater)
    service.setPreferences({ channel: 'beta' })
    await service.check()
    const downloaded = service.download()
    service.setPreferences({ channel: 'stable' })
    updater.check.mockResolvedValue(null)
    finish()
    await downloaded
    await vi.waitFor(() => expect(service.getState().phase).toBe('up-to-date'))
    service.applyOnQuit()
    expect(updater.install).not.toHaveBeenCalled()
  })

  it('allows prereleases on the beta channel only', async () => {
    const { service, updater } = await setup()
    await service.check()
    expect(updater.setPrereleases).toHaveBeenLastCalledWith(false)
    service.setPreferences({ channel: 'beta' })
    await vi.waitFor(() => expect(updater.setPrereleases).toHaveBeenLastCalledWith(true))
  })
})

describe('downloading and installing', () => {
  it('passes through downloading and verifying to ready', async () => {
    const updater = fakeUpdater()
    const phases: string[] = []
    const { service } = await setup(updater)
    updater.download.mockImplementation(async (onProgress) => {
      onProgress({ percent: 50, bytesPerSecond: 1, transferred: 50, total: 100 })
      phases.push(service.getState().phase)
      onProgress({ percent: 100, bytesPerSecond: 1, transferred: 100, total: 100 })
      phases.push(service.getState().phase)
    })
    await service.check()
    await service.download()
    expect(phases).toEqual(['downloading', 'verifying'])
    expect(service.getState().phase).toBe('ready')
  })

  it('can retry after a corrupted download', async () => {
    const updater = fakeUpdater()
    updater.download.mockRejectedValueOnce(new Error('sha512 checksum mismatch'))
    const { service } = await setup(updater)
    await service.check()
    await service.download()
    expect(service.getState()).toMatchObject({ phase: 'error', error: { code: 'corrupted' } })
    await service.download()
    expect(service.getState().phase).toBe('ready')
  })

  it('installs on quit, and only what was downloaded', async () => {
    const { service, updater } = await setup()
    await service.check()
    service.applyOnQuit()
    expect(updater.install).not.toHaveBeenCalled()
    await service.download()
    service.applyOnQuit()
    expect(updater.install).toHaveBeenCalledWith(false)
  })

  it('keeps the update for later when the quit is cancelled', async () => {
    const { service, updater, requestQuit } = await setup()
    service.setPreferences({ installOnQuit: false })
    await service.check()
    await service.download()
    expect(service.installNow()).toBe(true)
    expect(requestQuit).toHaveBeenCalled()
    service.cancelInstall()
    expect(service.getState().phase).toBe('ready')
    service.applyOnQuit()
    expect(updater.install).not.toHaveBeenCalled()
    service.installNow()
    service.applyOnQuit()
    expect(updater.install).toHaveBeenCalledWith(true)
  })
})

describe('what happened since the last launch', () => {
  it('records an installed update and shows its notes once', async () => {
    const first = await setup()
    first.service.start()
    await first.service.check()
    await first.service.download()
    first.service.applyOnQuit()
    first.service.stop()

    const second = await setup(fakeUpdater(null), {
      currentVersion: '1.1.0',
      directory: first.userData,
    })
    second.service.start()
    expect(second.service.getState()).toMatchObject({
      completed: { from: '1.0.0', to: '1.1.0' },
      whatsNew: { version: '1.1.0', notes: [{ text: 'Something new' }] },
      history: [{ from: '1.0.0', to: '1.1.0', outcome: 'installed' }],
    })
    second.service.dismissWhatsNew()
    expect(second.service.getState().whatsNew).toBeNull()
    second.service.stop()
  })

  it('reports an installation that did not happen', async () => {
    const userData = await temporaryDirectory()
    createRecovery(userData).prepare('1.0.0', '1.1.0', join(userData, 'cache'))
    const { service } = await setup(fakeUpdater(null), { directory: userData })
    service.start()
    expect(service.getState()).toMatchObject({
      phase: 'error',
      error: { code: 'install-failed' },
      history: [{ outcome: 'failed' }],
    })
    service.stop()
  })

  it('keeps the report of a failed installation past the start-up check', async () => {
    const userData = await temporaryDirectory()
    createRecovery(userData).prepare('1.0.0', '1.1.0', join(userData, 'cache'))
    const { service, updater } = await setup(fakeUpdater(null), { directory: userData })
    vi.useFakeTimers()
    service.start()
    await vi.advanceTimersByTimeAsync(STARTUP_CHECK_DELAY_MS)
    expect(updater.check).not.toHaveBeenCalled()
    expect(service.getState().error?.code).toBe('install-failed')
    service.stop()
  })

  it('does not reinstall a version that was rolled back', async () => {
    const userData = await temporaryDirectory()
    await writeFile(join(userData, 'updates.json'), '{}')
    const recovery = createRecovery(userData)
    recovery.prepare('1.0.0', '1.1.0', join(userData, 'cache'))
    await writeFile(
      join(userData, 'recovery', 'rolled-back.json'),
      JSON.stringify({ from: '1.0.0', to: '1.1.0', launches: 3 }),
    )
    recovery.clear()
    const { service, updater } = await setup(fakeUpdater(), { directory: userData })
    service.start()
    service.setPreferences({ autoDownload: true })
    await service.check()
    expect(updater.download).not.toHaveBeenCalled()
    expect(service.getState().installOnQuit).toBe(false)
    service.stop()
  })
})

describe('an unsupported build', () => {
  it('never checks', async () => {
    const userData = await temporaryDirectory()
    const service = createUpdateService({
      currentVersion: '1.0.0',
      updater: null,
      store: createUpdateStore(join(userData, 'updates.json')),
      recovery: createRecovery(userData),
      cacheDirectory: userData,
      localNotes: () => [],
      hadEarlierVersion: false,
      emit: () => undefined,
      requestQuit: () => undefined,
    })
    await service.check()
    expect(service.getState()).toMatchObject({ supported: false, phase: 'idle' })
  })
})
