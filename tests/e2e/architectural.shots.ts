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

test('captures redesigned right panel, Polish UI, interactions, widths and ultrawide', async ({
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

  // Switch to Polish via Settings, verify restart notice appears, revert to English -> hides, then back to Polish
  await page.keyboard.press('Control+,')
  const settings = page.getByRole('dialog', { name: 'Settings & Preferences' })
  await settings.getByRole('combobox', { name: 'Interface Language' }).selectOption('pl')
  const plSettings = page.getByRole('dialog', { name: 'Ustawienia i preferencje' })
  await expect(plSettings.getByRole('button', { name: 'Restartuj teraz' })).toBeVisible()
  await plSettings.getByRole('combobox', { name: 'Język interfejsu' }).selectOption('en')
  await expect(settings.getByRole('button', { name: 'Restart Now' })).toHaveCount(0)
  await settings.getByRole('combobox', { name: 'Interface Language' }).selectOption('pl')
  await expect(plSettings.getByRole('button', { name: 'Restartuj teraz' })).toBeVisible()
  await plSettings.getByRole('button', { name: 'Zamknij ustawienia' }).click()
  await expect(plSettings).toHaveCount(0)
  await page.waitForTimeout(250)

  // Verify topbar Edit menu is immediately translated in Polish with Ctrl+Z / Ctrl+Y shortcuts
  await page.getByRole('menuitem', { name: 'Edycja' }).click()
  const editMenu = page.getByRole('menu', { name: 'Edycja' })
  await expect(editMenu).toContainText('Cofnij')
  await expect(editMenu).toContainText('Ctrl+Z')
  await expect(editMenu).toContainText('Ponów')
  await expect(editMenu).toContainText('Ctrl+Y')
  await page.keyboard.press('Escape')
  await page.waitForTimeout(150)

  const rightSidebar = page.locator('#right-sidebar')
  await expect(rightSidebar).toContainText('Dostawcy AI')
  await expect(rightSidebar).toContainText('Claude')
  await expect(rightSidebar).toContainText('Codex')
  await expect(rightSidebar).toContainText('Grok')
  await expect(rightSidebar).toContainText('Spotify')

  // Capture close-up of the redesigned right panel (default ~412px) and full 1920x1080 IDE
  await rightSidebar.screenshot({ path: join(OUT_DIR, 'right-panel-412px.png') })
  await page.screenshot({ path: join(OUT_DIR, 'polish-providers-1920x1080.png') })

  // Verify "/" keyboard shortcut focuses search input when focus is inside right panel
  await rightSidebar.locator('section').first().focus()
  await page.keyboard.press('/')
  const searchInput = rightSidebar.getByRole('searchbox', { name: 'Szukaj dostawcy...' })
  await expect(searchInput).toBeFocused()
  await searchInput.fill('Grok')
  await expect(rightSidebar.locator('[data-provider-row="xai"]')).toBeVisible()
  await expect(rightSidebar.locator('[data-provider-row="anthropic"]')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(searchInput).toHaveValue('')

  // Verify filter tabs
  await rightSidebar.getByRole('tab', { name: 'Lokalne' }).click()
  await expect(rightSidebar.locator('[data-provider-row="ollama"]')).toBeVisible()
  await expect(rightSidebar.locator('[data-provider-row="anthropic"]')).toHaveCount(0)
  await rightSidebar.getByRole('tab', { name: 'Wszystkie' }).click()

  // Verify Spotify collapse & expand
  await rightSidebar.getByRole('button', { name: 'Zwiń odtwarzacz' }).click()
  await expect(rightSidebar.getByRole('button', { name: 'Rozwiń odtwarzacz' })).toBeVisible()
  await rightSidebar.getByRole('button', { name: 'Rozwiń odtwarzacz' }).click()

  // Stretch Spotify upward via the vertical resize handle and capture screenshot
  const handle = rightSidebar.getByRole('separator', { name: 'Resize Spotify player' })
  await handle.focus()
  for (let i = 0; i < 9; i++) {
    await page.keyboard.press('ArrowUp')
  }
  await page.waitForTimeout(250)
  await rightSidebar.screenshot({ path: join(OUT_DIR, 'right-panel-spotify-stretched.png') })
  await page.keyboard.press('Home')

  // If real lyrics are available for the currently playing Spotify track, toggle Lyrics ON and capture
  const lyricsBtn = rightSidebar.getByRole('button', { name: 'Tekst piosenki' })
  if (await lyricsBtn.isEnabled().catch(() => false)) {
    await lyricsBtn.click()
    await page.waitForTimeout(250)
    await rightSidebar.screenshot({ path: join(OUT_DIR, 'right-panel-spotify-lyrics.png') })
    await lyricsBtn.click()
  }

  // Verify 320px narrow right panel width (no overflow/overlap)
  await page.evaluate(() => {
    const el = document.getElementById('right-sidebar')
    if (el) el.style.width = '320px'
  })
  await page.waitForTimeout(150)
  await rightSidebar.screenshot({ path: join(OUT_DIR, 'right-panel-320px.png') })

  // Restore width to 412px and verify opening embedded Claude Code CLI window
  await page.evaluate(() => {
    const el = document.getElementById('right-sidebar')
    if (el) el.style.width = '412px'
  })
  const claudeOpenBtn = rightSidebar
    .locator('[data-provider-row="anthropic"]')
    .getByRole('button', { name: 'Otwórz CLI' })
  if (await claudeOpenBtn.isVisible().catch(() => false)) {
    await claudeOpenBtn.click()
    await expect(rightSidebar).toContainText('Claude Code')
    await page.waitForTimeout(1500)
    await rightSidebar.screenshot({ path: join(OUT_DIR, 'right-panel-claude-cli.png') })
    await rightSidebar.getByRole('button', { name: 'Zamknij sesję CLI' }).click()
  }

  expect(errors).toEqual([])
})
