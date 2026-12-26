/// <reference lib="dom" />
import { stat } from 'node:fs/promises'
import { join } from 'node:path'
import { version } from './app'
import { chooseSavePath, editorText, expect, openFolder, row, tab, test, textOf } from './workspace'

test('navigates the menubar with keyboard and opens About and Shortcuts dialogs', async ({
  planeto: { page, errors },
}) => {
  const menubar = page.getByRole('menubar', { name: 'Application Menu' })
  await page.keyboard.press('F10')
  await expect(menubar.getByRole('menuitem', { name: 'File', exact: true })).toBeFocused()

  await page.keyboard.press('ArrowRight')
  await expect(menubar.getByRole('menuitem', { name: 'Edit', exact: true })).toBeFocused()

  await page.keyboard.press('End')
  await expect(menubar.getByRole('menuitem', { name: 'Help', exact: true })).toBeFocused()
  await page.keyboard.press('Enter')

  const helpMenu = page.getByRole('menu', { name: 'Help' })
  await expect(helpMenu).toBeVisible()
  await expect(helpMenu.getByRole('menuitem', { name: 'Keyboard Shortcuts' })).toBeFocused()
  await page.keyboard.press('Enter')
  const shortcutsDialog = page.getByRole('dialog', { name: 'Keyboard Shortcuts' })
  await expect(shortcutsDialog).toBeVisible()
  await expect(shortcutsDialog).toContainText('Ctrl+Shift+P')
  await page.keyboard.press('Escape')
  await expect(shortcutsDialog).toHaveCount(0)

  await menubar.getByRole('menuitem', { name: 'Help', exact: true }).click()
  await page
    .getByRole('menu', { name: 'Help' })
    .getByRole('menuitem', { name: 'About PlanetoIDE' })
    .click()
  const aboutDialog = page.getByRole('dialog', { name: 'About PlanetoIDE' })
  await expect(aboutDialog).toBeVisible()
  await expect(aboutDialog).toContainText(`Version${version}`)
  await aboutDialog.getByRole('button', { name: 'Close' }).click()
  await expect(aboutDialog).toHaveCount(0)
  expect(errors).toEqual([])
})

test('opens files and runs commands via Go to File (Ctrl+P) and Command Palette (Ctrl+Shift+P)', async ({
  planeto: { app, page, errors },
  sandbox,
}) => {
  const folder = await sandbox.folder('palette-proj', {
    'src/alpha.ts': 'export const ALPHA = 42\n',
    'src/beta.ts': 'export const BETA = 99\n',
  })
  await openFolder(app, page, folder, 'palette-proj')

  await page.keyboard.press('Control+p')
  const palette = page.getByRole('dialog', { name: 'Go to File' })
  await expect(palette).toBeVisible()
  const input = palette.getByRole('combobox', { name: 'Search files and commands' })
  await input.fill('beta')
  await expect(palette.getByRole('option').first()).toContainText('beta.ts')
  await input.press('Enter')
  await expect(palette).toHaveCount(0)
  await expect(editorText(page)).toContainText('BETA = 99')

  // Open alpha.ts as well, then test Back / Forward navigation.
  await page.keyboard.press('Control+p')
  const secondPalette = page.getByRole('dialog', { name: 'Go to File' })
  await secondPalette.getByRole('combobox', { name: 'Search files and commands' }).fill('alpha')
  await expect(secondPalette.getByRole('option').first()).toContainText('alpha.ts')
  await page.keyboard.press('Enter')
  await expect(editorText(page)).toContainText('ALPHA = 42')

  const back = page.getByRole('banner').getByRole('button', { name: 'Back', exact: true })
  const forward = page.getByRole('banner').getByRole('button', { name: 'Forward', exact: true })
  await expect(back).not.toHaveAttribute('aria-disabled', 'true')
  await back.click()
  await expect(editorText(page)).toContainText('BETA = 99')
  await expect(forward).not.toHaveAttribute('aria-disabled', 'true')
  await forward.click()
  await expect(editorText(page)).toContainText('ALPHA = 42')

  // Command Palette toggles Zen Mode.
  await page.keyboard.press('Control+Shift+P')
  const cmdPalette = page.getByRole('dialog', { name: 'Command Palette' })
  await expect(cmdPalette).toBeVisible()
  await cmdPalette.getByRole('combobox').fill('>Zen Mode')
  await expect(cmdPalette.getByRole('option').first()).toContainText('Zen Mode')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: 'Exit Zen Mode' })).toBeVisible()
  await page.getByRole('button', { name: 'Exit Zen Mode' }).click()
  expect(errors).toEqual([])
})

test('saves a copy via File > Save As... and creates a new project via File > New Project...', async ({
  planeto: { app, page, errors },
  sandbox,
}) => {
  const folder = await sandbox.folder('save-as-proj', {
    'original.txt': 'hello world\n',
  })
  await openFolder(app, page, folder, 'save-as-proj')
  await row(page, 'original.txt').click()
  await expect(editorText(page)).toContainText('hello world')

  const copyPath = join(folder, 'copy.txt')
  await chooseSavePath(app, copyPath)
  await page
    .getByRole('menubar', { name: 'Application Menu' })
    .getByRole('menuitem', { name: 'File', exact: true })
    .click()
  await page
    .getByRole('menu', { name: 'File' })
    .getByRole('menuitem', { name: 'Save As...' })
    .click()

  await expect(tab(page, 'copy.txt')).toBeVisible()
  expect(await textOf(copyPath)).toBe('hello world\n')

  // New Project...
  const newProjectPath = join(sandbox.directory, 'fresh-project')
  await app.evaluate(({ dialog }, directory) => {
    dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [directory] })
  }, sandbox.directory)
  await page
    .getByRole('menubar', { name: 'Application Menu' })
    .getByRole('menuitem', { name: 'File', exact: true })
    .click()
  await page
    .getByRole('menu', { name: 'File' })
    .getByRole('menuitem', { name: 'New Project...' })
    .click()
  const dialog = page.getByRole('dialog', { name: 'New Project' })
  await dialog.getByRole('button', { name: 'Change...' }).click()
  await dialog.getByLabel('Project name').fill('fresh-project')
  await dialog.getByRole('button', { name: 'Create Project' }).click()
  await expect(dialog).toContainText('Project created')
  await dialog.getByRole('button', { name: 'Start Working' }).click()

  await expect(page.locator('#primary-sidebar')).toContainText('fresh-project')
  await expect(page.locator('#primary-sidebar')).toContainText('This folder is empty')
  expect((await stat(newProjectPath)).isDirectory()).toBe(true)
  expect(errors).toEqual([])
})
