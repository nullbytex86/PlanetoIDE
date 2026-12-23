/// <reference lib="dom" />
import { mkdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import type { ElectronApplication, Page } from '@playwright/test'
import { expect, test } from './app'
import { openFolder, row, test as workspaceTest } from './workspace'

const OUT_DIR = resolve(import.meta.dirname, '..', '..', 'artifacts', 'screenshots', 'update1')

async function setViewport(
  app: ElectronApplication,
  page: Page,
  width: number,
  height: number,
): Promise<void> {
  await app.evaluate(
    ({ BrowserWindow }, size) => {
      const win = BrowserWindow.getAllWindows()[0]
      win?.setMinimumSize(0, 0)
      win?.setContentSize(size.width, size.height)
    },
    { width, height },
  )
  const actual = await page.evaluate(() => ({
    width: window.innerWidth,
    height: window.innerHeight,
  }))
  if (actual.width !== width || actual.height !== height) {
    await page.setViewportSize({ width, height })
  }
  await page.evaluate(
    () =>
      new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
  )
  await page.waitForTimeout(400)
}

test('captures UPDATE 1 demo resolutions, modes, overlays and measures 3440x1440 proportions', async ({
  planeto: { app, page, errors },
}) => {
  await mkdir(OUT_DIR, { recursive: true })
  await expect(page.getByTestId('editor-ready')).toBeVisible()
  await expect(page.getByTestId('preview-ready')).toBeVisible()
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  // Wait for FPS samples to settle.
  await page.waitForTimeout(1500)

  for (const [width, height] of [
    [1366, 768],
    [1920, 1080],
    [2560, 1440],
    [3440, 1440],
  ] as const) {
    await setViewport(app, page, width, height)
    await page.screenshot({ path: join(OUT_DIR, `demo-${width}x${height}.png`) })
  }

  // Measure proportions at 3440x1440 per UPDATE1.md §9.
  const metrics = await page.evaluate(() => {
    const rect = (sel: string) => document.querySelector(sel)?.getBoundingClientRect()
    const act = rect('nav[aria-label="Activity Bar"]')
    const left = rect('#primary-sidebar')
    const right = rect('#right-sidebar')
    const bottom = rect('#bottom-panel')
    const editor = rect('#flow-canvas')
    const preview = rect('[data-region="preview"]')
    const center = (editor?.width ?? 0) + (preview?.width ?? 0)
    return {
      activityBarWidth: Math.round(act?.width ?? 0),
      leftSidebarWidth: Math.round(left?.width ?? 0),
      rightSidebarWidth: Math.round(right?.width ?? 0),
      bottomHeight: Math.round(bottom?.height ?? 0),
      bottomPercent: Number((((bottom?.height ?? 0) / window.innerHeight) * 100).toFixed(1)),
      editorShare: Number((((editor?.width ?? 0) / Math.max(1, center)) * 100).toFixed(1)),
      previewShare: Number((((preview?.width ?? 0) / Math.max(1, center)) * 100).toFixed(1)),
      scrollOverflow: [
        document.documentElement.scrollWidth - window.innerWidth,
        document.documentElement.scrollHeight - window.innerHeight,
      ],
    }
  })
  console.log('UPDATE1_3440_METRICS:', JSON.stringify(metrics))
  expect(metrics.activityBarWidth).toBeGreaterThanOrEqual(44)
  expect(metrics.activityBarWidth).toBeLessThanOrEqual(50)
  expect(metrics.leftSidebarWidth).toBeGreaterThanOrEqual(230)
  expect(metrics.leftSidebarWidth).toBeLessThanOrEqual(290)
  expect(metrics.rightSidebarWidth).toBeGreaterThanOrEqual(340)
  expect(metrics.rightSidebarWidth).toBeLessThanOrEqual(440)
  expect(metrics.bottomPercent).toBeGreaterThanOrEqual(20)
  expect(metrics.bottomPercent).toBeLessThanOrEqual(25)
  expect(metrics.editorShare).toBeGreaterThanOrEqual(48)
  expect(metrics.editorShare).toBeLessThanOrEqual(52)
  expect(metrics.scrollOverflow).toEqual([0, 0])

  // Layout modes & overlays at 1920x1080.
  await setViewport(app, page, 1920, 1080)
  const picker = () => page.getByRole('button', { name: /^Layout mode:/ })
  const pickMode = async (label: string) => {
    await picker().click()
    await page
      .getByRole('menu', { name: 'Layout Mode' })
      .getByRole('menuitemradio', { name: label })
      .click()
    await page.waitForTimeout(250)
  }

  for (const [label, slug] of [
    ['Code Only', 'mode-code-only'],
    ['Preview Only', 'mode-preview-only'],
    ['AI Focus', 'mode-ai-focus'],
    ['Split View', 'mode-split-view'],
  ] as const) {
    await pickMode(label)
    await page.screenshot({ path: join(OUT_DIR, `${slug}.png`) })
  }

  // Zen Mode.
  await page.keyboard.press('Alt+Shift+Z')
  await page.waitForTimeout(250)
  await page.screenshot({ path: join(OUT_DIR, 'mode-zen.png') })
  await page.getByRole('button', { name: 'Exit Zen Mode' }).click()
  await page.waitForTimeout(250)

  // File menu open.
  await page
    .getByRole('menubar', { name: 'Application Menu' })
    .getByRole('menuitem', { name: 'File', exact: true })
    .click()
  await page.waitForTimeout(200)
  await page.screenshot({ path: join(OUT_DIR, 'overlay-file-menu.png') })
  await page.keyboard.press('Escape')

  // Layout Picker open.
  await picker().click()
  await page.waitForTimeout(200)
  await page.screenshot({ path: join(OUT_DIR, 'overlay-layout-picker.png') })
  await page.keyboard.press('Escape')

  // Command Palette open.
  await page.keyboard.press('Control+Shift+P')
  await page.waitForTimeout(200)
  await page.screenshot({ path: join(OUT_DIR, 'overlay-command-palette.png') })
  await page.keyboard.press('Escape')

  expect(errors).toEqual([])
})

workspaceTest(
  'captures UPDATE 1 live project at 1920x1080',
  async ({ planeto: { app, page, errors }, sandbox }) => {
    await mkdir(OUT_DIR, { recursive: true })
    const folder = await sandbox.folder('live-demo', {
      'src/index.ts':
        'export function orbit(radius: number): number {\n  return radius * 2 * Math.PI\n}\n',
      'README.md': '# Live Demo\n',
    })
    await setViewport(app, page, 1920, 1080)
    await openFolder(app, page, folder, 'live-demo')
    await row(page, 'src').click()
    await row(page, 'src/index.ts').click()
    await page.waitForTimeout(600)
    await page.screenshot({ path: join(OUT_DIR, 'live-1920x1080.png') })
    expect(errors).toEqual([])
  },
)
