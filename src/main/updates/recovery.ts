/**
 * The way back from an update that does not start. Before installing, the running version's own
 * installer is kept aside and a marker is written; the marker is removed once the new version has
 * started properly. Pure module (no electron), used by the bootstrap before the app is loaded.
 */
import { spawn } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { readJsonFile, writeJsonFile } from './persistence'

/** Launches of a new version that never became healthy before a rollback is offered. */
export const MAX_FAILED_LAUNCHES = 2

export interface PendingUpdate {
  readonly from: string
  readonly to: string
  readonly launches: number
}

/** `--updated` keeps the user's data, `/S` is silent, `--force-run` starts the app afterwards. */
const ROLLBACK_ARGS = ['--updated', '/S', '--force-run']

/** The folder electron-updater keeps `installer.exe` in, named by `app-update.yml`. */
export function updaterCacheDirectory(resourcesPath: string, localAppData: string): string {
  let name = 'planetoide-updater'
  try {
    const config = readFileSync(join(resourcesPath, 'app-update.yml'), 'utf8')
    name = /^updaterCacheDirName:\s*['"]?([^'"\r\n]+)/m.exec(config)?.[1]?.trim() ?? name
  } catch {
    // Not an installed build; the default name is what the installer would use.
  }
  return join(localAppData, name)
}

export function createRecovery(userData: string) {
  const directory = join(userData, 'recovery')
  const marker = join(directory, 'pending-update.json')
  const rolledBack = join(directory, 'rolled-back.json')
  const installer = join(directory, 'previous-setup.exe')

  const read = (path: string): PendingUpdate | null => {
    const raw = readJsonFile(path)
    return typeof raw?.['from'] === 'string' && typeof raw['to'] === 'string'
      ? { from: raw['from'], to: raw['to'], launches: Number(raw['launches']) || 0 }
      : null
  }

  return {
    installerPath: installer,
    /** `false` when the current version's installer is not there to be kept. */
    prepare(from: string, to: string, cacheDirectory: string): boolean {
      mkdirSync(directory, { recursive: true })
      const source = join(cacheDirectory, 'installer.exe')
      // An installer kept for an older version must not pose as this one's.
      rmSync(installer, { force: true })
      const kept = existsSync(source)
      if (kept) copyFileSync(source, installer)
      writeJsonFile(marker, { from, to, launches: 0 })
      return kept
    },
    pending: (): PendingUpdate | null => read(marker),
    /** Counts one launch of the new version that has not yet proven healthy. */
    countLaunch(currentVersion: string): PendingUpdate | null {
      const pending = read(marker)
      if (pending === null || pending.to !== currentVersion) return null
      const next = { ...pending, launches: pending.launches + 1 }
      writeJsonFile(marker, next)
      return next
    },
    clear(): void {
      rmSync(marker, { force: true })
    },
    canRollBack: (): boolean => existsSync(installer),
    /**
     * Starts the previous installer and records why; the caller must quit at once. Rejects when
     * it cannot be started, and then keeps the marker so that the offer is made again.
     */
    async rollBack(pending: PendingUpdate): Promise<void> {
      const child = spawn(installer, ROLLBACK_ARGS, { detached: true, stdio: 'ignore' })
      await new Promise<void>((resolve, reject) => {
        child.once('spawn', resolve)
        child.once('error', reject)
      })
      child.unref()
      writeJsonFile(rolledBack, pending)
      rmSync(marker, { force: true })
    },
    /** Reports a rollback once. */
    takeRolledBack(): PendingUpdate | null {
      const result = read(rolledBack)
      if (result !== null) rmSync(rolledBack, { force: true })
      return result
    },
  }
}

export type Recovery = ReturnType<typeof createRecovery>
