/**
 * `UpdaterPort` on top of electron-updater. The update source is the `publish` entry baked into
 * `app-update.yml` at build time; nothing at run time can change it.
 */
import electronUpdater from 'electron-updater'
import type { Logger } from '../core/logger'
import type { UpdaterPort } from './service'

export function createElectronUpdaterPort(
  log: Logger,
  manual = process.platform === 'darwin',
): UpdaterPort {
  const { autoUpdater } = electronUpdater
  autoUpdater.autoDownload = false
  // Installing goes through the service, which keeps the way back first.
  autoUpdater.autoInstallOnAppQuit = false
  autoUpdater.disableWebInstaller = true
  autoUpdater.logger = log
  // Failures also reject the promises below; without a listener the event would throw.
  autoUpdater.on('error', () => undefined)

  return {
    manual,
    setPrereleases(allowed) {
      autoUpdater.allowPrerelease = allowed
      autoUpdater.allowDowngrade = false
    },
    async check() {
      const result = await autoUpdater.checkForUpdates()
      if (result === null || !result.isUpdateAvailable) return null
      const { version, releaseDate, releaseNotes, files } = result.updateInfo
      return {
        version,
        releaseDate: releaseDate ?? null,
        sizeBytes: files[0]?.size ?? null,
        notes: Array.isArray(releaseNotes)
          ? releaseNotes.map((entry) => entry.note ?? '').join('\n')
          : (releaseNotes ?? ''),
      }
    },
    async download(onProgress) {
      const listener = ({
        percent,
        bytesPerSecond,
        transferred,
        total,
      }: {
        percent: number
        bytesPerSecond: number
        transferred: number
        total: number
      }) => onProgress({ percent, bytesPerSecond, transferred, total })
      autoUpdater.on('download-progress', listener)
      try {
        await autoUpdater.downloadUpdate()
      } finally {
        autoUpdater.removeListener('download-progress', listener)
      }
    },
    install(relaunch) {
      autoUpdater.quitAndInstall(true, relaunch)
    },
  }
}
