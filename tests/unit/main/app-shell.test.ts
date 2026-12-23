import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { createCloseGuard } from '../../../src/main/core/close-guard'
import { requestedFolder } from '../../../src/main/core/launch-arguments'
import { createLogger } from '../../../src/main/core/logger'
import { unpackedPath } from '../../../src/main/language/server-process'
import { createBackupStore } from '../../../src/main/workspace/backups'
import { isBufferBackup, type BufferBackup } from '../../../src/shared/app'
import { removeTemporaryDirectories, temporaryDirectory } from './temp-directory'

afterAll(removeTemporaryDirectories)

describe('the folder named on the command line', () => {
  it('takes folders, stands a file for its folder and ignores switches', async () => {
    const root = await temporaryDirectory()
    await mkdir(join(root, 'project'))
    await writeFile(join(root, 'project', 'a.ts'), '')
    const ask = (...argv: string[]) => requestedFolder({ argv, cwd: root }, 1)

    expect(ask('app.exe')).toBeNull()
    expect(ask('app.exe', '--flag', 'project')).toBe(join(root, 'project'))
    expect(ask('app.exe', join('project', 'a.ts'))).toBe(join(root, 'project'))
    expect(ask('app.exe', 'missing')).toBeNull()
    expect(ask('app.exe', '.')).toBe(root)
  })
})

describe('log rotation', () => {
  it('keeps a bounded number of files', async () => {
    const directory = await temporaryDirectory()
    const log = createLogger(directory, 'main', 100, 3)
    for (let i = 0; i < 20; i++) log.info('x'.repeat(60), i)
    expect((await readdir(directory)).sort()).toEqual(['main.1.log', 'main.2.log', 'main.log'])
    expect(await readFile(join(directory, 'main.log'), 'utf8')).toContain('INFO')
  })
})

describe('files that leave the archive', () => {
  it('points at the unpacked copy', () => {
    expect(unpackedPath('C:\\a\\resources\\app.asar\\node_modules\\typescript')).toBe(
      'C:\\a\\resources\\app.asar.unpacked\\node_modules\\typescript',
    )
    expect(unpackedPath('C:\\src\\node_modules\\typescript')).toBe(
      'C:\\src\\node_modules\\typescript',
    )
  })
})

const backup: BufferBackup = {
  path: 'src/a.ts',
  content: 'unsaved',
  baseVersion: 'v1',
  eol: 'lf',
  hasBom: false,
}

describe('unsaved buffers', () => {
  it('are kept per folder and removed with an empty list', async () => {
    const store = createBackupStore(await temporaryDirectory())
    await store.save('one', [backup])
    expect(await store.load('one')).toEqual([backup])
    expect(await store.load('two')).toEqual([])
    await store.save('one', [])
    expect(await store.load('one')).toEqual([])
  })

  it('are not brought back by a write that a discard overtook', async () => {
    const store = createBackupStore(await temporaryDirectory())
    const writing = store.save('one', [backup])
    store.discard('one')
    await writing
    expect(await store.load('one')).toEqual([])
  })

  it('cannot name a file outside the folder', () => {
    expect(isBufferBackup({ ...backup, path: '../escape' })).toBe(false)
    expect(isBufferBackup({ ...backup, path: 'C:/Windows/a' })).toBe(false)
    expect(isBufferBackup(backup)).toBe(true)
  })

  it('are dropped when the window closes by choice, and only then', () => {
    const closingCleanly = vi.fn()
    const guard = createCloseGuard({
      askUnsaved: () => Promise.resolve('cancel'),
      requestSaveAll: () => undefined,
      closeWindow: () => undefined,
      closingCleanly,
    })
    // Nothing was ever unsaved here: what a crash left behind stays.
    guard.handleClose()
    expect(closingCleanly).not.toHaveBeenCalled()
    guard.setUnsavedCount(1)
    guard.handleClose()
    expect(closingCleanly).not.toHaveBeenCalled()
    guard.setUnsavedCount(0)
    guard.handleClose()
    expect(closingCleanly).toHaveBeenCalledTimes(1)
  })
})
