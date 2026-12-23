/// <reference lib="dom" />
// Run: npx playwright test -c tests/e2e/shots.config.ts (after `npm run build`).
import { mkdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import type { ElectronApplication, Page } from '@playwright/test'
import {
  bottomPanel,
  initRepository,
  runInTerminal,
  showView,
  startTerminal,
  startTerminalButton,
  terminalRows,
} from './developer'
import { answerWith, expect, openFolder, row, sidebar, test } from './workspace'

const OUT = resolve(import.meta.dirname, '..', '..', 'artifacts', 'screenshots')

async function resize(app: ElectronApplication, page: Page, width: number, height: number) {
  await app.evaluate(
    ({ BrowserWindow }, size) => {
      const window = BrowserWindow.getAllWindows()[0]
      window?.setMinimumSize(0, 0)
      window?.setContentSize(size.width, size.height)
    },
    { width, height },
  )
  await page.setViewportSize({ width, height })
}

for (const [width, height] of [
  [1920, 1080],
  [1366, 768],
] as const) {
  test(`captures the developer tools at ${width}x${height}`, async ({
    planeto: { app, page, errors },
    sandbox,
  }) => {
    const folder = await sandbox.folder('demo-project', {
      'main.ts': "const count: number = 'three'\nexport { count }\n",
      'notes.txt': 'first line\nthe old needle\nlast line\n',
      'src/more.txt': 'another needle here\n',
    })
    initRepository(folder)
    await writeFile(join(folder, 'notes.txt'), 'first line\nthe new needle\nlast line\n', 'utf8')
    await writeFile(join(folder, 'added.txt'), 'brand new\n', 'utf8')
    await mkdir(OUT, { recursive: true })
    const shot = async (view: string) => {
      await page.evaluate(() => document.fonts.ready.then(() => undefined))
      await page.waitForTimeout(800)
      await page.screenshot({ path: join(OUT, `phase-4-${view}-${width}x${height}.png`) })
    }

    await resize(app, page, width, height)
    await openFolder(app, page, folder, 'demo-project')
    await expect(startTerminalButton(page)).toBeEnabled()
    await shot('terminal-empty')

    await startTerminal(page)
    // The default prompt shows the temporary path, which contains the user name.
    await runInTerminal(page, "function prompt { 'PS demo-project> ' }; Clear-Host")
    await runInTerminal(page, 'Get-Content notes.txt')
    await expect(terminalRows(page)).toContainText('the new needle')
    await shot('terminal-live')

    await showView(page, 'Search')
    await sidebar(page).getByRole('searchbox', { name: 'Search text' }).fill('needle')
    await expect(
      sidebar(page)
        .getByRole('status')
        .filter({ hasText: /results in/ }),
    ).toBeVisible()
    await shot('search')

    await showView(page, 'Source Control')
    const scm = sidebar(page).getByRole('group', { name: 'Source Control' })
    const change = scm.getByRole('button', {
      name: 'notes.txt, Modified, not staged. Show changes',
    })
    await expect(change).toBeVisible()
    await shot('source-control')

    await change.click()
    await expect(page.getByTestId('diff-view')).toContainText('the new needle')
    await shot('diff')
    await page.getByTestId('diff-view').getByRole('button', { name: 'Close diff' }).click()

    await showView(page, 'Search')
    await answerWith(app, 'Trust Folder')
    await page
      .getByRole('navigation', { name: 'Activity Bar' })
      .getByRole('button', { name: /^Explorer/ })
      .click()
    await row(page, 'main.ts').click()
    await bottomPanel(page)
      .getByRole('tab', { name: /^Problems/ })
      .click()
    await expect(bottomPanel(page).locator('[data-problem]')).toHaveCount(1, { timeout: 30_000 })
    await shot('problems')
    expect(errors).toEqual([])
  })
}
