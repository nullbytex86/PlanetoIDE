/// <reference lib="dom" />
import { readFile, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import {
  otherDialogs,
  dirtyTab,
  editorInput,
  editorText,
  expect,
  holdFolderDialog,
  openFolder,
  row,
  saved,
  tab,
  test,
  textOf,
  toolbar,
  typeFirstLine,
  type Sandbox,
} from './workspace'
import type { RunningApp } from './app'

const ORIGINAL = 'const DISK_MARKER = 1\n'
const OUTSIDE = 'const OUTSIDE_MARKER = 2\n'
const MINE = `// MINE\n${ORIGINAL}`

/** Opens a folder with `main.js` and shows that file in the editor. */
async function openMain({ app, page }: RunningApp, sandbox: Sandbox): Promise<string> {
  const folder = await sandbox.folder('alpha', { 'main.js': ORIGINAL })
  await openFolder(app, page, folder, 'alpha')
  await row(page, 'main.js').click()
  await expect(editorText(page)).toContainText('DISK_MARKER')
  return join(folder, 'main.js')
}

async function editMain(page: Page): Promise<void> {
  await typeFirstLine(page, '// MINE')
  await expect(dirtyTab(page, 'main.js')).toBeVisible()
}

const conflictBar = (page: Page) => page.getByRole('region', { name: 'File conflict' })

test('saves with Ctrl+S, keeping CRLF and the BOM byte for byte', async ({
  planeto: { app, page, errors },
  sandbox,
}) => {
  const bom = '\uFEFF'
  const folder = await sandbox.folder('alpha', {
    'main.js': `${bom}const a = 1\r\nconst b = 'zażółć'\r\n`,
    'unix.js': 'const c = 3\n',
  })
  await openFolder(app, page, folder, 'alpha')
  const status = page.getByRole('contentinfo', { name: 'Status Bar' })

  await row(page, 'main.js').click()
  await expect(editorText(page)).toContainText('const')
  await expect(status).toContainText('UTF-8 with BOM')
  await typeFirstLine(page, '// header')
  await expect(dirtyTab(page, 'main.js')).toBeVisible()
  await expect(status).toContainText('1 unsaved')
  await page.keyboard.press('Control+s')
  await expect(saved(page, 'main.js')).toBeVisible()
  await expect(tab(page, 'main.js')).toBeVisible()
  expect(await readFile(join(folder, 'main.js'))).toEqual(
    Buffer.from(`${bom}// header\r\nconst a = 1\r\nconst b = 'zażółć'\r\n`, 'utf8'),
  )

  await row(page, 'unix.js').click()
  await expect(editorText(page)).toContainText('3')
  await typeFirstLine(page, '// unix')
  await page.keyboard.press('Control+s')
  await expect(saved(page, 'unix.js')).toBeVisible()
  expect(await readFile(join(folder, 'unix.js'))).toEqual(Buffer.from('// unix\nconst c = 3\n'))
  expect(errors).toEqual([])
})

test('saves every unsaved file with Ctrl+Shift+S', async ({ planeto: { app, page }, sandbox }) => {
  const folder = await sandbox.folder('alpha', {
    'one.js': 'const ONE = 1\n',
    'two.js': 'const TWO = 2\n',
  })
  await openFolder(app, page, folder, 'alpha')
  for (const [file, marker] of [
    ['one.js', 'ONE'],
    ['two.js', 'TWO'],
  ] as const) {
    await row(page, file).click()
    await expect(editorText(page)).toContainText(marker)
    await typeFirstLine(page, '// all')
    await expect(dirtyTab(page, file)).toBeVisible()
  }
  await page.keyboard.press('Control+Shift+S')
  await expect(page.getByRole('status').filter({ hasText: 'All files saved.' })).toBeVisible()
  expect(await textOf(join(folder, 'one.js'))).toBe('// all\nconst ONE = 1\n')
  expect(await textOf(join(folder, 'two.js'))).toBe('// all\nconst TWO = 2\n')
})

test('loads an outside change into a clean document', async ({ planeto, sandbox }) => {
  const file = await openMain(planeto, sandbox)
  await writeFile(file, OUTSIDE)
  await expect(editorText(planeto.page)).toContainText('OUTSIDE_MARKER')
  await expect(tab(planeto.page, 'main.js')).toBeVisible()
  expect(planeto.errors).toEqual([])
})

test('never overwrites an outside change until told to: Cancel, then Overwrite', async ({
  planeto,
  sandbox,
}) => {
  const { page, errors } = planeto
  const file = await openMain(planeto, sandbox)
  await editMain(page)
  await writeFile(file, OUTSIDE)
  await expect(conflictBar(page)).toContainText('This file changed on disk')

  await page.keyboard.press('Control+s')
  const dialog = page.getByRole('dialog', { name: 'main.js changed on disk' })
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused()
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toBeHidden()
  expect(await textOf(file)).toBe(OUTSIDE)
  await expect(dirtyTab(page, 'main.js')).toBeVisible()

  await page.keyboard.press('Control+s')
  await dialog.getByRole('button', { name: 'Overwrite' }).click()
  await expect(saved(page, 'main.js')).toBeVisible()
  expect(await textOf(file)).toBe(MINE)
  await expect(tab(page, 'main.js')).toBeVisible()
  await expect(conflictBar(page)).toHaveCount(0)
  expect(errors).toEqual([])
})

test('drops the edits on Reload from Disk', async ({ planeto, sandbox }) => {
  const { page, errors } = planeto
  const file = await openMain(planeto, sandbox)
  await editMain(page)
  await writeFile(file, OUTSIDE)
  await expect(conflictBar(page)).toBeVisible()

  await page.keyboard.press('Control+s')
  await page
    .getByRole('dialog', { name: 'main.js changed on disk' })
    .getByRole('button', { name: 'Reload from Disk' })
    .click()
  await expect(editorText(page)).toContainText('OUTSIDE_MARKER')
  await expect(editorText(page)).not.toContainText('MINE')
  await expect(tab(page, 'main.js')).toBeVisible()
  await expect(conflictBar(page)).toHaveCount(0)
  expect(await textOf(file)).toBe(OUTSIDE)
  expect(errors).toEqual([])
})

test('recreates a file deleted outside with Save Again', async ({ planeto, sandbox }) => {
  const { page, errors } = planeto
  const file = await openMain(planeto, sandbox)
  await editMain(page)
  await rm(file)
  await expect(conflictBar(page)).toContainText('This file was deleted on disk.')

  await page.keyboard.press('Control+s')
  const dialog = page.getByRole('dialog', { name: 'main.js was deleted on disk' })
  await expect(dialog).toBeVisible()
  await expect(stat(file)).rejects.toThrow()
  await dialog.getByRole('button', { name: 'Save Again' }).click()
  await expect(saved(page, 'main.js')).toBeVisible()
  expect(await textOf(file)).toBe(MINE)
  expect(errors).toEqual([])
})

test('asks before closing a deleted file with unsaved edits', async ({ planeto, sandbox }) => {
  const { app, page, errors } = planeto
  const file = await openMain(planeto, sandbox)
  await editMain(page)
  await rm(file)
  await expect(conflictBar(page)).toContainText('This file was deleted on disk.')
  const dialog = page.getByRole('dialog', { name: 'main.js was deleted on disk' })
  const barClose = conflictBar(page).getByRole('button', { name: 'Close', exact: true })

  await barClose.click()
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused()
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toBeHidden()
  await expect(dirtyTab(page, 'main.js')).toBeVisible()
  await expect(editorText(page)).toContainText('MINE')

  // The tab button and the shortcut ask the same question, not "Save changes?".
  await page.getByRole('button', { name: 'Close main.js' }).click()
  await expect(dialog).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(dirtyTab(page, 'main.js')).toBeVisible()

  await page.keyboard.press('Control+w')
  await dialog.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(page.getByRole('tab', { name: /^main\.js/ })).toHaveCount(0)
  await expect(stat(file)).rejects.toThrow()
  expect(await otherDialogs(app)).toEqual([])
  expect(errors).toEqual([])
})

test('closes a clean tab of a deleted file without asking', async ({ planeto, sandbox }) => {
  const { page, errors } = planeto
  const file = await openMain(planeto, sandbox)
  await rm(file)
  // The tree losing the entry shows that the deletion has been noticed.
  await expect(row(page, 'main.js')).toHaveCount(0)
  await page.getByRole('button', { name: 'Close main.js' }).click()
  await expect(page.getByRole('tab', { name: /^main\.js/ })).toHaveCount(0)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(stat(file)).rejects.toThrow()
  expect(errors).toEqual([])
})

test('locks the editor while another folder is being opened', async ({ planeto, sandbox }) => {
  const { app, page, errors } = planeto
  await openMain(planeto, sandbox)
  const cancelDialog = await holdFolderDialog(app)
  await toolbar(page, 'Open Folder').click()

  await editorInput(page).focus()
  await page.keyboard.type('LOST')
  await expect(
    page.getByRole('alert').filter({ hasText: 'Cannot edit in read-only editor' }),
  ).toBeVisible()
  await expect(editorText(page)).not.toContainText('LOST')
  await expect(tab(page, 'main.js')).toBeVisible()

  // Backing out of the dialog unlocks the editor again.
  await cancelDialog()
  await editMain(page)
  await expect(editorText(page)).not.toContainText('LOST')
  expect(errors).toEqual([])
})

test('asks before closing a dirty tab: Cancel, then Save', async ({ planeto, sandbox }) => {
  const { app, page, errors } = planeto
  const file = await openMain(planeto, sandbox)
  await editMain(page)
  const dialog = page.getByRole('dialog', { name: 'Save changes to main.js?' })

  await page.keyboard.press('Control+w')
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(dirtyTab(page, 'main.js')).toBeVisible()
  expect(await textOf(file)).toBe(ORIGINAL)

  await page.getByRole('button', { name: 'Close main.js' }).click()
  await dialog.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('tab', { name: /^main\.js/ })).toHaveCount(0)
  expect(await textOf(file)).toBe(MINE)
  // The tab question is the app's own dialog, not a native one.
  expect(await otherDialogs(app)).toEqual([])
  expect(errors).toEqual([])
})

test("discards the edits of a tab closed with Don't Save", async ({ planeto, sandbox }) => {
  const { page, errors } = planeto
  const file = await openMain(planeto, sandbox)
  await editMain(page)

  await page.getByRole('button', { name: 'Close main.js' }).click()
  await page
    .getByRole('dialog', { name: 'Save changes to main.js?' })
    .getByRole('button', { name: "Don't Save" })
    .click()
  await expect(page.getByRole('tab', { name: /^main\.js/ })).toHaveCount(0)
  expect(await textOf(file)).toBe(ORIGINAL)

  await row(page, 'main.js').click()
  await expect(editorText(page)).toContainText('DISK_MARKER')
  await expect(editorText(page)).not.toContainText('MINE')
  await expect(tab(page, 'main.js')).toBeVisible()
  expect(errors).toEqual([])
})

test('does not pretend to save the demo project', async ({ planeto: { page, errors } }) => {
  await expect(editorText(page)).toContainText('friction')
  await typeFirstLine(page, '// demo edit')
  await expect(dirtyTab(page, 'main.js')).toBeVisible()

  await page.keyboard.press('Control+s')
  const alert = page.getByRole('alert').filter({ hasText: /\S/ })
  await expect(alert).toContainText(
    'Could not save main.js. Not available in the demo project: nothing is written to disk.',
  )
  await expect(dirtyTab(page, 'main.js')).toBeVisible()
  await expect(saved(page, 'main.js')).toHaveCount(0)
  await alert.getByRole('button', { name: 'Dismiss message' }).click()
  await expect(alert).toHaveCount(0)

  await page.keyboard.press('Control+Shift+S')
  await expect(alert).toContainText('The demo project is not saved.')

  await page.getByRole('button', { name: 'Close main.js' }).click()
  const dialog = page.getByRole('dialog', { name: 'Discard unsaved changes?' })
  await expect(dialog.getByRole('button', { name: 'Save', exact: true })).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Discard changes' }).click()
  await expect(page.getByRole('tab', { name: /^main\.js/ })).toHaveCount(0)
  expect(errors).toEqual([])
})
