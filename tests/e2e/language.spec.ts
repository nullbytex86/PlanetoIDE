import { appProcesses, bottomPanel } from './developer'
import {
  answerWith,
  askedDialogs,
  editorInput,
  expect,
  LANGUAGE_TRUST_DIALOG,
  openFolder,
  row,
  saved,
  test,
  textOf,
  typeFirstLine,
} from './workspace'
import { join } from 'node:path'

test('reports a TypeScript error in Problems and the status bar, and clears it', async ({
  planeto: { app, page, errors },
  sandbox,
}) => {
  const folder = await sandbox.folder('alpha', {
    'main.ts': "const count: number = 'three'\nexport { count }\n",
  })
  await openFolder(app, page, folder, 'alpha')
  await answerWith(app, 'Trust Folder')
  await row(page, 'main.ts').click()

  const statusBar = page.getByRole('contentinfo', { name: 'Status Bar' })
  const problems = statusBar.getByRole('button', { name: /errors?, \d+ warnings?/ })
  await expect(problems).toHaveAccessibleName(/^1 error, 0 warnings/, { timeout: 30_000 })
  expect(await askedDialogs(app)).toEqual([LANGUAGE_TRUST_DIALOG])
  await problems.click()

  const panel = bottomPanel(page)
  await expect(panel.getByRole('heading', { name: 'Problems · Open files' })).toBeVisible()
  const problem = panel.locator('[data-problem]')
  await expect(problem).toHaveCount(1)
  await expect(problem).toContainText("Type 'string' is not assignable to type 'number'")
  await problem.click()
  await expect(editorInput(page)).toBeFocused()

  await page.keyboard.press('Control+a')
  await page.keyboard.type('export const count: number = 3')
  await expect(panel).toContainText('No problems in open files.', { timeout: 30_000 })
  await expect(problems).toHaveAccessibleName(/^0 errors, 0 warnings/)
  expect(errors).toEqual([])
})

test('starts no language server without trust and leaves the editor usable', async ({
  planeto: { app, page, errors },
  sandbox,
}) => {
  const folder = await sandbox.folder('alpha', {
    'main.ts': "const count: number = 'three'\nexport { count }\n",
    'other.ts': 'export const other = 1\n',
  })
  await openFolder(app, page, folder, 'alpha')
  await answerWith(app, 'Cancel')
  await row(page, 'main.ts').click()

  const statusBar = page.getByRole('contentinfo', { name: 'Status Bar' })
  const stopped = statusBar.getByRole('button', { name: 'Language server not running' })
  await expect(stopped).toBeVisible()
  expect(await askedDialogs(app)).toEqual([LANGUAGE_TRUST_DIALOG])
  await stopped.click()
  const panel = bottomPanel(page)
  await expect(panel).toContainText('Folder not trusted')
  await expect(panel.locator('[data-problem]')).toHaveCount(0)
  expect((await appProcesses(app)).languageServers).toBe(0)

  await typeFirstLine(page, '// still editable')
  await page.keyboard.press('Control+s')
  await expect(saved(page, 'main.ts')).toBeVisible()
  expect(await textOf(join(folder, 'main.ts'))).toContain('// still editable\n')

  // A refusal stays: another file does not ask again.
  await row(page, 'other.ts').click()
  await expect(stopped).toBeVisible()
  expect(await askedDialogs(app)).toEqual([LANGUAGE_TRUST_DIALOG])

  // Restarting asks again, and control: with trust the server does run.
  await answerWith(app, 'Trust Folder')
  await panel.getByRole('button', { name: 'Restart language server' }).click()
  await expect(panel.locator('[data-problem]')).toHaveCount(1, { timeout: 30_000 })
  expect(await askedDialogs(app)).toEqual([LANGUAGE_TRUST_DIALOG, LANGUAGE_TRUST_DIALOG])
  expect((await appProcesses(app)).languageServers).toBeGreaterThan(0)
  expect(errors).toEqual([])
})
