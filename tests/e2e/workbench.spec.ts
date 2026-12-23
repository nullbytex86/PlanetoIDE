/// <reference lib="dom" />
import type { Locator, Page } from '@playwright/test'
import { attachSkill, expect, setContentSize, test } from './app'
import { row } from './workspace'

/** With attached context the composer edits a component; without, it holds a plain prompt. */
const composer = (page: Page, name = 'Prompt') => page.getByRole('textbox', { name, exact: true })
const activity = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Activity Bar' }).getByRole('button', { name, exact: true })

/** How much of the element is cut off by the window or by a clipping ancestor, in pixels. */
const clipped = (locator: Locator) =>
  locator.evaluate((element) => {
    const own = element.getBoundingClientRect()
    let { left, top, right, bottom } = own
    const clip = (box: { left: number; top: number; right: number; bottom: number }) => {
      left = Math.max(left, box.left)
      top = Math.max(top, box.top)
      right = Math.min(right, box.right)
      bottom = Math.min(bottom, box.bottom)
    }
    clip({ left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight })
    for (let parent = element.parentElement; parent; parent = parent.parentElement) {
      const style = getComputedStyle(parent)
      if (style.overflowX !== 'visible' || style.overflowY !== 'visible') {
        clip(parent.getBoundingClientRect())
      }
    }
    return {
      horizontal: Math.round(own.width - Math.max(0, right - left)),
      vertical: Math.round(own.height - Math.max(0, bottom - top)),
    }
  })

test('loads Monaco and its workers without CSP violations', async ({
  planeto: { page, errors },
}) => {
  const complaints: string[] = []
  page.on('console', (message) => {
    const text = message.text()
    if (/content security policy|refused to|could not create web worker/i.test(text)) {
      complaints.push(text)
    }
  })
  await page.addInitScript(() => {
    const violations: string[] = []
    Object.assign(window, { violations })
    document.addEventListener('securitypolicyviolation', (event) => {
      violations.push(`${event.effectiveDirective} ${event.blockedURI}`)
    })
  })
  // Listeners have to be in place before Monaco loads.
  await page.reload()

  const editor = page.getByTestId('editor-ready')
  await expect(editor.locator('.view-lines')).toContainText('startApp')
  // Explorer is the default active activity; only click it if not already pressed.
  const explorerBtn = activity(page, 'Explorer')
  if ((await explorerBtn.getAttribute('aria-pressed')) !== 'true') await explorerBtn.click()
  await row(page, 'src/styles').click()
  for (const [file, text] of [
    ['src/components/TopBar.tsx', 'renderTopBar'],
    ['src/styles/theme.css', '--bg-canvas'],
    ['package.json', 'starter-workspace'],
    ['README.md', 'Open a local project folder'],
    ['src/app.ts', 'startApp'],
  ] as const) {
    await row(page, file).click()
    await expect(editor.locator('.view-lines')).toContainText(text)
  }
  await expect.poll(() => page.workers().length).toBeGreaterThan(0)
  await page.evaluate(() => document.fonts.ready.then(() => undefined))

  expect(
    await page.evaluate(() => (window as unknown as { violations: string[] }).violations),
  ).toEqual([])
  expect(complaints).toEqual([])
  expect(errors).toEqual([])
})

test('restores a prompt from history into the composer without sending it', async ({
  planeto: { page, errors },
}) => {
  const prompt = 'Make the planets pulse to the beat'
  await attachSkill(page)
  const editing = composer(page, 'Edit Component with AI')
  await editing.fill(prompt)
  await editing.press('Control+Enter')
  await expect(editing).toHaveValue('')

  // From the hub, with the right sidebar closed and nothing attached any more.
  await page
    .locator('#right-sidebar')
    .getByRole('button', { name: /^Remove Skill:/ })
    .click()
  await page.getByRole('button', { name: 'Close panel' }).click()
  await expect(page.locator('#right-sidebar')).toBeHidden()
  await activity(page, 'Vibe & Project Hub').click()
  const sidebar = page.locator('#primary-sidebar')
  await sidebar.getByRole('button', { name: 'Prompts' }).click()
  const entry = sidebar.getByRole('listitem').getByRole('button', { name: prompt })
  await entry.click()
  await expect(composer(page)).toBeVisible()
  await expect(composer(page)).toHaveValue(prompt)
  await expect(composer(page)).toBeFocused()
  // Restoring is not sending: the history still has the one entry.
  await expect(sidebar.locator('li:has(time)')).toHaveCount(1)
  expect(errors).toEqual([])
})

test('lists the sample diagnostics in Problems with their totals', async ({
  planeto: { page },
}) => {
  await page.getByRole('tab', { name: 'Problems' }).click()
  const panel = page.locator('#bottom-panel').getByRole('tabpanel')
  await expect(panel.getByRole('status')).toHaveText('1 hint')
  await expect(panel.locator('[data-problem]')).toHaveCount(1)
  await expect(panel).toContainText('Sample data, not code analysis.')
})

test('fits the editor, bottom panel and status bar into 1366x768', async ({
  planeto: { app, page },
}) => {
  await setContentSize({ app, page }, 1366, 768)
  await expect.poll(() => page.evaluate(() => window.innerHeight)).toBe(768)
  const editor = page.getByTestId('editor-ready')
  await expect(editor.locator('.view-lines')).toContainText('startApp')

  for (const target of [
    page.locator('#flow-canvas'),
    editor,
    page.locator('#bottom-panel'),
    page.getByRole('textbox', { name: 'Demo terminal input' }),
    page.getByRole('contentinfo', { name: 'Status Bar' }),
  ]) {
    await expect(target).toBeVisible()
    await expect.poll(() => clipped(target)).toEqual({ horizontal: 0, vertical: 0 })
  }
  // The height the shell reserves for the editor row, and room for a few lines of code.
  expect((await page.locator('#flow-canvas').boundingBox())?.height).toBeGreaterThanOrEqual(180)
  expect((await editor.boundingBox())?.height).toBeGreaterThanOrEqual(88)
  expect(
    await page.evaluate(() => [
      document.documentElement.scrollWidth - window.innerWidth,
      document.documentElement.scrollHeight - window.innerHeight,
    ]),
  ).toEqual([0, 0])
})
