/// <reference lib="dom" />
import { mkdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { expect, test } from './app'

const OUT_DIR = resolve(
  import.meta.dirname,
  '..',
  '..',
  'artifacts',
  'screenshots',
  'architectural',
)

test('captures redesigned left Explorer inspector with TopBar.tsx highlighted and Outline card', async ({
  planeto: { app, page, errors },
}) => {
  await mkdir(OUT_DIR, { recursive: true })
  await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows()[0]
    win?.setMinimumSize(0, 0)
    win?.setContentSize(1920, 1080)
  })
  const actual = await page.evaluate(() => ({
    width: window.innerWidth,
    height: window.innerHeight,
  }))
  if (actual.width !== 1920 || actual.height !== 1080) {
    await page.setViewportSize({ width: 1920, height: 1080 })
  }
  await expect(page.getByTestId('editor-ready')).toBeVisible()
  await page.evaluate(() => document.fonts.ready.then(() => undefined))

  // Switch to Polish
  await page.keyboard.press('Control+,')
  const settings = page.getByRole('dialog', { name: 'Settings & Preferences' })
  await settings.getByRole('combobox', { name: 'Interface Language' }).selectOption('pl')
  const plSettings = page.getByRole('dialog', { name: 'Ustawienia i preferencje' })
  await plSettings.getByRole('button', { name: 'Zamknij ustawienia' }).click()
  await page.waitForTimeout(200)

  const leftSidebar = page.locator('#primary-sidebar')
  await expect(leftSidebar).toContainText('Eksplorator')
  await expect(leftSidebar).toContainText('Drzewo')
  await expect(leftSidebar).toContainText('Zależności')
  await expect(leftSidebar).toContainText('Ostatnie')
  await expect(leftSidebar).toContainText('Git')
  await expect(leftSidebar).toContainText('Struktura projektu / Outline')

  // Click TopBar.tsx so it highlights with purple glow & populates Outline with TopBarProps / renderTopBar
  await leftSidebar.locator('[data-path="src/components/TopBar.tsx"]').click()
  await expect(leftSidebar).toContainText('TopBarProps')
  await expect(leftSidebar).toContainText('renderTopBar')
  await page.waitForTimeout(250)

  await leftSidebar.screenshot({ path: join(OUT_DIR, 'explorer-redesign-left.png') })
  await page.screenshot({ path: join(OUT_DIR, 'explorer-redesign-1920x1080.png') })

  // Verify filter chips (*.tsx)
  await leftSidebar.getByRole('button', { name: '*.tsx' }).click()
  await expect(leftSidebar.locator('[data-path="src/components/TopBar.tsx"]')).toBeVisible()
  await expect(leftSidebar.locator('[data-path="README.md"]')).toHaveCount(0)
  await leftSidebar.getByRole('button', { name: '*.tsx' }).click()

  expect(errors).toEqual([])
})
