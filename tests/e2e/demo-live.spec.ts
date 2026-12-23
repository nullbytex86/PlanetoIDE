import { bottomPanel, showView, startTerminalButton, terminalInput } from './developer'
import { expect, openFolder, showExplorer, sidebar, test, toolbar, tree } from './workspace'
import type { Page } from '@playwright/test'

const statusBar = (page: Page) => page.getByRole('contentinfo', { name: 'Status Bar' })
const bottomTab = (page: Page, name: string) =>
  bottomPanel(page).getByRole('tab', { name: new RegExp(`^${name}`) })

async function expectDemo(page: Page): Promise<void> {
  await bottomTab(page, 'Terminal').click()
  await expect(bottomPanel(page).getByText('Terminal · Demo')).toBeVisible()
  await expect(terminalInput(page)).toHaveCount(0)
  await bottomTab(page, 'Problems').click()
  await expect(bottomPanel(page)).toContainText('Language Services · Preview')
  await expect(statusBar(page).getByTitle('Sample data, not a real repository')).toBeVisible()
  await expect(statusBar(page).getByTitle('Sample data, not real code analysis')).toBeVisible()
  await showView(page, 'Search')
  await expect(sidebar(page).getByTitle('Searches the bundled demo project')).toBeVisible()
  await showView(page, 'Source Control')
  await expect(sidebar(page).getByText('Source Control · Demo')).toBeVisible()
  await bottomTab(page, 'Terminal').click()
}

test.fixme('uses demo data without a folder and real services with one', async ({
  planeto: { app, page, errors },
  sandbox,
}) => {
  const folder = await sandbox.folder('alpha', { 'a.txt': 'a' })
  await expectDemo(page)

  await openFolder(app, page, folder, 'alpha')
  await expect(startTerminalButton(page)).toBeVisible()
  await expect(bottomPanel(page).getByText('Terminal · Demo')).toBeHidden()
  await expect(statusBar(page).getByTitle(/^Sample data/)).toHaveCount(0)
  await showView(page, 'Search')
  await expect(sidebar(page).getByTitle('Searches the bundled demo project')).toHaveCount(0)
  await expect(sidebar(page).getByRole('search', { name: 'Search in project' })).toBeVisible()
  await showView(page, 'Source Control')
  await expect(sidebar(page).getByRole('group', { name: 'Source Control' })).toBeVisible()
  await expect(sidebar(page).getByText('Source Control · Demo')).toHaveCount(0)

  await showExplorer(page)
  await toolbar(page, 'Recent Folders').click()
  await page.getByRole('menuitem', { name: 'Close Folder' }).click()
  await expect(tree(page, 'Workspace')).toBeVisible()
  await expectDemo(page)
  expect(errors).toEqual([])
})
