/**
 * The real entry point. It depends on almost nothing, so that it still runs when an update has
 * broken the app, and then offers the previous version back.
 */
import { app, dialog, net } from 'electron'
import {
  createRecovery,
  MAX_FAILED_LAUNCHES,
  RollbackRefused,
  type PendingUpdate,
  type RollbackRefusal,
} from './updates/recovery'
import { publishedInstallerHashes } from './updates/release-manifest'

// Built as its own file next to this one; the variable keeps the bundler from merging them.
const APP_ENTRY = './app.js'

const REFUSALS: Record<RollbackRefusal, readonly [english: string, polish: string]> = {
  changed: [
    'The kept installer has changed since it was saved, so it was not run.',
    'Zachowany instalator zmienił się od czasu zapisania, więc nie został uruchomiony.',
  ],
  'not-genuine': [
    'The kept installer is not the one of the official release, so it was not run.',
    'Zachowany instalator nie jest instalatorem z oficjalnego wydania, więc nie został uruchomiony.',
  ],
  unverified: [
    'The kept installer could not be checked against the official release (no connection?), so it was not run.',
    'Nie udało się porównać zachowanego instalatora z oficjalnym wydaniem (brak połączenia?), więc nie został uruchomiony.',
  ],
}

async function offerRollback(pending: PendingUpdate, reason: string): Promise<void> {
  const recovery = createRecovery(app.getPath('userData'))
  const polish = app.getLocale().startsWith('pl')
  const choice = dialog.showMessageBoxSync({
    type: 'error',
    title: 'PlanetoIDE',
    message: polish
      ? `PlanetoIDE ${pending.to} nie uruchamia się poprawnie.`
      : `PlanetoIDE ${pending.to} does not start properly.`,
    detail: `${
      polish
        ? `Można przywrócić wersję ${pending.from}. Ustawienia i projekty pozostaną bez zmian.`
        : `Version ${pending.from} can be restored. Settings and projects are kept.`
    }\n\n${reason}`,
    buttons: polish
      ? [`Przywróć ${pending.from}`, 'Spróbuj uruchomić']
      : [`Restore ${pending.from}`, 'Try to start'],
    defaultId: 0,
    cancelId: 1,
    noLink: true,
  })
  if (choice !== 0) return
  try {
    await recovery.rollBack(pending, (version) =>
      publishedInstallerHashes(version, (url, init) => net.fetch(url, init)),
    )
    app.exit(0)
  } catch (error) {
    console.error('The previous version could not be restored', error)
    dialog.showErrorBox(
      'PlanetoIDE',
      `${
        polish
          ? 'Nie udało się przywrócić poprzedniej wersji. Pobierz instalator ze strony wydań.'
          : 'The previous version could not be restored. Download the installer from the releases page.'
      }\nhttps://github.com/nullbytex86/PlanetoIDE/releases\n\n${
        error instanceof RollbackRefused ? REFUSALS[error.reason][polish ? 1 : 0] : String(error)
      }`,
    )
  }
}

// Held by the first instance only; a second one hands over its arguments and leaves.
if (app.requestSingleInstanceLock({ argv: process.argv, cwd: process.cwd() })) {
  const recovery = createRecovery(app.getPath('userData'))
  const pending = app.isPackaged ? recovery.countLaunch(app.getVersion()) : null
  const failing = pending !== null && recovery.canRollBack() ? pending : null

  try {
    // Top-level await: Electron must not become ready before the app has registered its schemes.
    await import(/* @vite-ignore */ APP_ENTRY)
    if (failing !== null && failing.launches > MAX_FAILED_LAUNCHES) {
      void app.whenReady().then(() => offerRollback(failing, ''))
    }
  } catch (error) {
    console.error('PlanetoIDE could not be loaded', error)
    void app.whenReady().then(async () => {
      const reason = error instanceof Error ? error.message : String(error)
      if (failing !== null) await offerRollback(failing, reason)
      else dialog.showErrorBox('PlanetoIDE', reason)
      app.exit(1)
    })
  }
} else app.quit()
