import { join } from 'node:path'
import { showView } from './developer'
import { editorText, expect, openFolder, sidebar, test, textOf } from './workspace'

test('searches the folder on disk and replaces only after confirmation', async ({
  planeto: { app, page, errors },
  sandbox,
}) => {
  const folder = await sandbox.folder('alpha', {
    'first.txt': 'a needle here\nnothing\n',
    'src/second.txt': 'another needle\n',
    'other.txt': 'hay only\n',
  })
  await openFolder(app, page, folder, 'alpha')
  await showView(page, 'Search')
  const search = sidebar(page).getByRole('search', { name: 'Search in project' })
  const statuses = sidebar(page).getByRole('status')
  const summary = statuses.filter({ hasText: /results? in|No results/ })

  await search.getByRole('searchbox', { name: 'Search text' }).fill('needle')
  await expect(summary).toContainText('2 results in 2 files')
  await sidebar(page)
    .getByRole('button', { name: /^src\/second\.txt, line 1:/ })
    .click()
  await expect(editorText(page)).toContainText('another')

  await sidebar(page).getByRole('textbox', { name: 'Replacement text' }).fill('thread')
  await sidebar(page).getByRole('button', { name: 'Replace all' }).click()
  const dialog = page.getByRole('dialog', { name: 'Replace 2 matches in 2 files?' })
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toBeHidden()
  expect(await textOf(join(folder, 'first.txt'))).toBe('a needle here\nnothing\n')

  await sidebar(page).getByRole('button', { name: 'Replace all' }).click()
  await dialog.getByRole('button', { name: 'Replace', exact: true }).click()
  await expect(statuses.filter({ hasText: 'Replaced 2 matches in 2 files.' })).toBeVisible()
  // The search runs again on the new content and finds nothing.
  await expect(statuses.filter({ hasText: 'No results.' })).toBeVisible()
  expect(await textOf(join(folder, 'first.txt'))).toBe('a thread here\nnothing\n')
  expect(await textOf(join(folder, 'src/second.txt'))).toBe('another thread\n')
  expect(await textOf(join(folder, 'other.txt'))).toBe('hay only\n')
  // The open document follows the file.
  await expect(editorText(page)).toContainText('thread')
  expect(errors).toEqual([])
})
