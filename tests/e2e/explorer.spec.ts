/// <reference lib="dom" />
import { rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  answerWith,
  otherDialogs,
  chooseFolder,
  dirtyTab,
  editorText,
  expect,
  openFolder,
  row,
  saved,
  showExplorer,
  sidebar,
  tab,
  test,
  textOf,
  toolbar,
  trashedPaths,
  tree,
  typeFirstLine,
} from './workspace'

const exists = (path: string): Promise<boolean> =>
  stat(path).then(
    () => true,
    () => false,
  )

test('opens a real folder, lists it lazily and opens its files', async ({
  planeto: { app, page, errors },
  sandbox,
}) => {
  const folder = await sandbox.folder('alpha', {
    'main.js': 'const ALPHA_MARKER = 1\n',
    'src/app.ts': 'export const NESTED_MARKER = 2\n',
  })
  const statusBar = page.getByRole('contentinfo', { name: 'Status Bar' })
  await showExplorer(page)

  // A cancelled folder dialog changes nothing.
  await chooseFolder(app, null)
  await page.keyboard.press('Control+o')
  await expect(tree(page, 'Workspace')).toBeVisible()

  await openFolder(app, page, folder, 'alpha')
  await expect(statusBar).toContainText('alpha')
  await expect(statusBar.getByText('Demo', { exact: true })).toHaveCount(0)
  await expect(sidebar(page).getByRole('treeitem')).toHaveCount(2)
  await expect(row(page, 'src')).toHaveAttribute('aria-expanded', 'false')
  await expect(row(page, 'src/app.ts')).toHaveCount(0)

  await row(page, 'src').click()
  await row(page, 'src/app.ts').click()
  await expect(editorText(page)).toContainText('NESTED_MARKER')
  await row(page, 'main.js').click()
  await expect(editorText(page)).toContainText('ALPHA_MARKER')
  expect(errors).toEqual([])
})

test('opens a folder from the File menu and with Ctrl+O', async ({
  planeto: { app, page },
  sandbox,
}) => {
  const first = await sandbox.folder('first', { 'a.txt': 'a' })
  const second = await sandbox.folder('second', { 'b.txt': 'b' })
  await showExplorer(page)

  await chooseFolder(app, first)
  await page
    .getByRole('menubar', { name: 'Application Menu' })
    .getByRole('menuitem', { name: 'File', exact: true })
    .click()
  await page
    .getByRole('menu', { name: 'File' })
    .getByRole('menuitem', { name: /Open Folder/ })
    .click()
  await expect(tree(page, 'first')).toBeVisible()

  await chooseFolder(app, second)
  await page.keyboard.press('Control+o')
  await expect(tree(page, 'second')).toBeVisible()
  await expect(row(page, 'b.txt')).toBeVisible()
  await expect(row(page, 'a.txt')).toHaveCount(0)
})

test('creates files and folders on disk and refuses bad names', async ({
  planeto: { app, page, errors },
  sandbox,
}) => {
  const folder = await sandbox.folder('alpha', { 'taken.txt': 'keep me' })
  await openFolder(app, page, folder, 'alpha')

  await toolbar(page, 'New File').click()
  const fileName = sidebar(page).getByRole('textbox', { name: 'New file name' })
  await fileName.fill('a:b')
  await expect(sidebar(page).getByRole('alert')).toHaveText(/\S/)
  await expect(fileName).toHaveAttribute('aria-invalid', 'true')
  await fileName.fill('taken.txt')
  await fileName.press('Enter')
  await expect(sidebar(page).getByRole('alert')).toHaveText(/\S/)
  expect(await textOf(join(folder, 'taken.txt'))).toBe('keep me')
  await fileName.fill('notes.md')
  await fileName.press('Enter')
  await expect(row(page, 'notes.md')).toBeFocused()
  expect(await textOf(join(folder, 'notes.md'))).toBe('')

  await toolbar(page, 'New Folder').click()
  const folderName = sidebar(page).getByRole('textbox', { name: 'New folder name' })
  await folderName.fill('lib')
  await folderName.press('Enter')
  await expect(row(page, 'lib')).toBeVisible()
  expect((await stat(join(folder, 'lib'))).isDirectory()).toBe(true)

  // Through the context menu, inside the new folder.
  await row(page, 'lib').click({ button: 'right' })
  await page
    .getByRole('menu', { name: 'Actions for lib' })
    .getByRole('menuitem', { name: 'New File' })
    .click()
  await fileName.fill('inner.ts')
  await fileName.press('Enter')
  await expect(row(page, 'lib/inner.ts')).toBeVisible()
  expect(await exists(join(folder, 'lib', 'inner.ts'))).toBe(true)

  // Escape leaves the disk alone.
  await toolbar(page, 'New File').click()
  await fileName.fill('never.txt')
  await fileName.press('Escape')
  await expect(fileName).toHaveCount(0)
  expect(await exists(join(folder, 'lib', 'never.txt'))).toBe(false)
  expect(errors).toEqual([])
})

test('renames a file and a folder, keeping open edits', async ({
  planeto: { app, page, errors },
  sandbox,
}) => {
  const folder = await sandbox.folder('alpha', {
    'old.js': 'const OLD_MARKER = 1\n',
    'src/app.ts': 'export const APP_MARKER = 2\n',
  })
  await openFolder(app, page, folder, 'alpha')

  await row(page, 'old.js').click()
  await expect(editorText(page)).toContainText('OLD_MARKER')
  await row(page, 'old.js').press('F2')
  const oldName = sidebar(page).getByRole('textbox', { name: 'New name for old.js' })
  await oldName.fill('new.js')
  await oldName.press('Enter')
  await expect(row(page, 'new.js')).toBeVisible()
  await expect(tab(page, 'new.js')).toBeVisible()
  await expect(tab(page, 'old.js')).toHaveCount(0)
  await expect(editorText(page)).toContainText('OLD_MARKER')
  expect(await exists(join(folder, 'old.js'))).toBe(false)
  expect(await textOf(join(folder, 'new.js'))).toBe('const OLD_MARKER = 1\n')

  await row(page, 'src').click()
  await row(page, 'src/app.ts').click()
  await expect(editorText(page)).toContainText('APP_MARKER')
  await typeFirstLine(page, '// unsaved')
  await expect(dirtyTab(page, 'app.ts')).toBeVisible()

  await row(page, 'src').press('F2')
  const srcName = sidebar(page).getByRole('textbox', { name: 'New name for src' })
  await srcName.fill('lib')
  await srcName.press('Enter')
  await expect(row(page, 'lib/app.ts')).toBeVisible()
  await expect(dirtyTab(page, 'app.ts')).toBeVisible()
  await expect(editorText(page)).toContainText('unsaved')

  await page.keyboard.press('Control+s')
  await expect(saved(page, 'app.ts')).toBeVisible()
  expect(await textOf(join(folder, 'lib', 'app.ts'))).toBe(
    '// unsaved\nexport const APP_MARKER = 2\n',
  )
  expect(await exists(join(folder, 'src'))).toBe(false)
  expect(errors).toEqual([])
})

test('refuses to rename onto a deleted file that still has a tab', async ({
  planeto: { app, page, errors },
  sandbox,
}) => {
  const folder = await sandbox.folder('alpha', {
    'a.js': 'const A_MARKER = 1\n',
    'b.js': 'const B_MARKER = 2\n',
  })
  await openFolder(app, page, folder, 'alpha')
  await row(page, 'a.js').click()
  await expect(editorText(page)).toContainText('A_MARKER')
  await typeFirstLine(page, '// unsaved')
  await expect(dirtyTab(page, 'a.js')).toBeVisible()
  await rm(join(folder, 'a.js'))
  await expect(row(page, 'a.js')).toHaveCount(0)

  await row(page, 'b.js').press('F2')
  const name = sidebar(page).getByRole('textbox', { name: 'New name for b.js' })
  await name.fill('a.js')
  await name.press('Enter')
  await expect(sidebar(page).getByRole('alert')).toContainText(
    'An open tab still uses the name a.js. Close it first.',
  )
  expect(await textOf(join(folder, 'b.js'))).toBe('const B_MARKER = 2\n')
  expect(await exists(join(folder, 'a.js'))).toBe(false)
  await expect(dirtyTab(page, 'a.js')).toBeVisible()
  await expect(editorText(page)).toContainText('unsaved')
  expect(errors).toEqual([])
})

test('moves entries to the Recycle Bin only after confirmation', async ({
  planeto: { app, page, errors },
  sandbox,
}) => {
  const folder = await sandbox.folder('alpha', {
    'clean.js': 'const CLEAN_MARKER = 1\n',
    'dirty.js': 'const DIRTY_MARKER = 2\n',
    'dir/inner.txt': 'inner',
  })
  await openFolder(app, page, folder, 'alpha')
  await row(page, 'clean.js').click()
  await expect(editorText(page)).toContainText('CLEAN_MARKER')

  await answerWith(app, 'Cancel')
  await row(page, 'clean.js').press('Delete')
  await expect.poll(async () => (await otherDialogs(app)).length).toBe(1)
  expect((await otherDialogs(app))[0]).toEqual({
    message: 'Move "clean.js" to the Recycle Bin?',
    buttons: ['Move to Recycle Bin', 'Cancel'],
  })
  await expect(row(page, 'clean.js')).toBeFocused()
  await expect(tab(page, 'clean.js')).toBeVisible()
  expect(await exists(join(folder, 'clean.js'))).toBe(true)

  await answerWith(app, 'Move to Recycle Bin')
  await row(page, 'clean.js').press('Delete')
  await expect(row(page, 'clean.js')).toHaveCount(0)
  await expect(tab(page, 'clean.js')).toHaveCount(0)
  expect(await exists(join(folder, 'clean.js'))).toBe(false)

  await row(page, 'dirty.js').click()
  await expect(editorText(page)).toContainText('DIRTY_MARKER')
  await typeFirstLine(page, '// unsaved')
  await row(page, 'dirty.js').click({ button: 'right' })
  await page
    .getByRole('menu', { name: 'Actions for dirty.js' })
    .getByRole('menuitem', { name: 'Delete' })
    .click()
  await expect(row(page, 'dirty.js')).toHaveCount(0)
  // Unsaved text is not thrown away with the file.
  await expect(dirtyTab(page, 'dirty.js')).toBeVisible()
  await expect(page.getByRole('region', { name: 'File conflict' })).toContainText(
    'This file was deleted on disk.',
  )

  await row(page, 'dir').press('Delete')
  await expect(row(page, 'dir')).toHaveCount(0)
  expect(await exists(join(folder, 'dir'))).toBe(false)
  expect(await trashedPaths(app)).toEqual(['alpha/clean.js', 'alpha/dirty.js', 'alpha/dir'])
  expect(errors).toEqual([])
})

test('shows files added and removed outside the app, and refreshes on demand', async ({
  planeto: { app, page },
  sandbox,
}) => {
  const folder = await sandbox.folder('alpha', { 'one.txt': '1' })
  await openFolder(app, page, folder, 'alpha')

  await writeFile(join(folder, 'two.txt'), '2')
  await expect(row(page, 'two.txt')).toBeVisible()
  await rm(join(folder, 'one.txt'))
  await expect(row(page, 'one.txt')).toHaveCount(0)
  await toolbar(page, 'Refresh').click()
  await expect(sidebar(page).getByRole('treeitem')).toHaveCount(1)
})
