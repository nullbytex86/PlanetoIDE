import { join } from 'node:path'
import {
  bottomPanel,
  appProcesses,
  runInTerminal,
  startTerminal,
  startTerminalButton,
  terminalInput,
  terminalRows,
} from './developer'
import { expect, openFolder, test, textOf } from './workspace'

test('runs commands of a real shell in the opened folder', async ({
  planeto: { app, page, errors },
  sandbox,
}) => {
  const folder = await sandbox.folder('alpha', { 'a.txt': 'a' })
  await openFolder(app, page, folder, 'alpha')
  await startTerminal(page)
  // The shell was asked for and the user went nowhere else, so it has the focus.
  await expect(terminalInput(page)).toBeFocused()

  // The expected text differs from the typed line, so an echo alone cannot pass.
  await runInTerminal(page, 'Write-Output ("RESULT-" + (6 * 7))')
  await expect(terminalRows(page)).toContainText('RESULT-42')

  await runInTerminal(page, 'Set-Content -Path made-by-shell.txt -Value from-shell')
  await expect
    .poll(() => textOf(join(folder, 'made-by-shell.txt')).catch(() => ''))
    .toContain('from-shell')

  await runInTerminal(page, 'exit 3')
  await expect(
    bottomPanel(page).getByRole('button', { name: 'Windows PowerShell exited (3)' }),
  ).toBeVisible()
  expect(errors).toEqual([])
})

test('opens a second shell and closes it', async ({ planeto: { app, page, errors }, sandbox }) => {
  const folder = await sandbox.folder('alpha', { 'a.txt': 'a' })
  await openFolder(app, page, folder, 'alpha')
  await startTerminal(page)
  const panel = bottomPanel(page)
  const sessions = panel.getByRole('list', { name: 'Terminal sessions' }).getByRole('listitem')
  await expect(sessions).toHaveCount(1)

  await panel.getByRole('combobox', { name: 'Shell for new terminals' }).selectOption({
    label: 'Command Prompt',
  })
  await panel.getByRole('button', { name: 'New terminal' }).click()
  await expect(sessions).toHaveCount(2)
  await runInTerminal(page, 'set /a 6*7*100')
  await expect(terminalRows(page)).toContainText('4200')

  await panel.getByRole('button', { name: 'Close terminal Command Prompt' }).click()
  await expect(sessions).toHaveCount(1)
  await expect(terminalRows(page)).not.toContainText('4200')
  expect(errors).toEqual([])
})

test('opening a folder starts no shell process', async ({
  planeto: { app, page, errors },
  sandbox,
}) => {
  const folder = await sandbox.folder('alpha', { 'a.txt': 'a' })
  await openFolder(app, page, folder, 'alpha')
  await expect(bottomPanel(page)).toContainText('No terminal is open.')
  // Enabled once the shells are known, which is when one could have been started.
  await expect(startTerminalButton(page)).toBeEnabled()
  await page.waitForTimeout(2_000)
  expect((await appProcesses(app)).shells).toEqual([])
  await expect(terminalInput(page)).toHaveCount(0)

  // Control: the same look finds the shell once it has been asked for.
  await startTerminal(page)
  expect((await appProcesses(app)).shells).toContain('powershell.exe')
  expect(errors).toEqual([])
})
