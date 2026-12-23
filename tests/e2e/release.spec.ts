/** The production shell: the settings tabs for updates and "About", and recovery after a crash. */
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { createProfile, launch, removeProfile, test as appTest, version } from './app'
import {
  createSandbox,
  dirtyTab,
  editorText,
  expect,
  openFolder,
  releaseApp,
  row,
  stubNative,
  textOf,
  typeFirstLine,
} from './workspace'

appTest('settings show the update controls and keep the chosen channel', async ({ planeto }) => {
  const { page, errors } = planeto
  await page.keyboard.press('Control+,')
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Updates', exact: true }).click()

  await expect(dialog.getByText('Current version')).toBeVisible()
  await expect(dialog.getByText(version).first()).toBeVisible()
  const channel = dialog.getByRole('combobox', { name: 'Update channel' })
  await channel.selectOption('beta')
  await expect(channel).toHaveValue('beta')

  await dialog.getByRole('button', { name: 'About PlanetoIDE', exact: true }).click()
  await expect(dialog.getByText('Electron', { exact: true })).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Report a problem' })).toBeVisible()

  await dialog.getByRole('button', { name: 'Updates', exact: true }).click()
  await expect(channel).toHaveValue('beta')
  expect(errors).toEqual([])
})

appTest('unsaved text comes back after the process is killed', async ({ playwright }) => {
  const profile = await createProfile()
  const sandbox = await createSandbox()
  const folder = await sandbox.folder('crash', { 'notes.txt': 'on disk\n' })
  try {
    const first = await launch(profile, playwright._electron)
    await stubNative(first.app, sandbox.directory)
    await openFolder(first.app, first.page, folder, 'crash')
    await row(first.page, 'notes.txt').click()
    await expect(editorText(first.page)).toContainText('on disk')
    await typeFirstLine(first.page, 'never saved')
    await expect(dirtyTab(first.page, 'notes.txt')).toBeVisible()
    // Longer than the delay before buffers are backed up.
    await first.page.waitForTimeout(4000)
    const exited = new Promise((done) => first.app.process().once('exit', done))
    // The whole tree: helper processes left behind would keep the profile locked.
    execFileSync('taskkill', ['/pid', String(first.app.process().pid), '/t', '/f'])
    await exited

    const second = await launch(profile, playwright._electron)
    try {
      await stubNative(second.app, sandbox.directory)
      await expect(dirtyTab(second.page, 'notes.txt')).toBeVisible()
      await expect(editorText(second.page)).toContainText('never saved')
      expect(await textOf(join(folder, 'notes.txt'))).toBe('on disk\n')
    } finally {
      await releaseApp(second.app)
      await second.app.close()
    }
  } finally {
    await removeProfile(profile)
    await removeProfile(sandbox.directory)
  }
})
