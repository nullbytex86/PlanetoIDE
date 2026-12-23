/**
 * Closing the application ends everything it started. Only descendants of the process launched
 * here are ever looked at.
 */
import {
  bottomPanel,
  processes,
  processTree,
  runInTerminal,
  showView,
  startTerminal,
  terminalReady,
  terminalRows,
} from './developer'
import { createProfile, launch, removeProfile } from './app'
import {
  answerWith,
  createSandbox,
  expect,
  openFolder,
  releaseApp,
  row,
  sidebar,
  stubNative,
  test,
} from './workspace'

test('leaves no process behind when the application closes', async ({
  playwright: { _electron },
}) => {
  test.setTimeout(90_000)
  const profile = await createProfile()
  const sandbox = await createSandbox()
  const running = await launch(profile, _electron)
  let closed = false
  try {
    const { app, page } = running
    await stubNative(app, sandbox.directory)
    const folder = await sandbox.folder('alpha', { 'main.ts': "const a: number = 'b'\n" })
    await openFolder(app, page, folder, 'alpha')
    await answerWith(app, 'Trust Folder')
    await startTerminal(page)

    // A long-running child of the shell, a second shell, the language server and a search.
    await runInTerminal(page, 'ping -t 127.0.0.1')
    await expect(terminalRows(page)).toContainText('127.0.0.1:')
    await bottomPanel(page).getByRole('button', { name: 'New terminal' }).click()
    await terminalReady(page)
    await row(page, 'main.ts').click()
    await expect(
      page.getByRole('contentinfo', { name: 'Status Bar' }).getByRole('button', {
        name: /^1 error,/,
      }),
    ).toBeVisible({ timeout: 30_000 })
    await showView(page, 'Search')
    await sidebar(page).getByRole('searchbox', { name: 'Search text' }).fill('number')
    await expect(sidebar(page).getByRole('button', { name: /^main\.ts, line 1:/ })).toBeVisible()

    const root = await app.evaluate(() => process.pid)
    const started = processTree(root)
    const names = started.map((entry) => entry.Name.toLowerCase())
    expect(names).toContain('powershell.exe')
    expect(names).toContain('ping.exe')
    expect(started.some((entry) => entry.CommandLine?.includes('typescript-language-server'))).toBe(
      true,
    )

    await releaseApp(app)
    await app.close()
    closed = true

    const survivors = () => {
      const alive = processes()
      return started
        .filter((entry) =>
          alive.some(
            (other) => other.ProcessId === entry.ProcessId && other.Created === entry.Created,
          ),
        )
        .map((entry) => `${entry.Name} (${entry.ProcessId})`)
    }
    await expect.poll(survivors, { timeout: 20_000 }).toEqual([])
  } finally {
    if (!closed) {
      await releaseApp(running.app)
      await running.app.close().catch(() => undefined)
    }
    await removeProfile(sandbox.directory)
    await removeProfile(profile)
  }
})
