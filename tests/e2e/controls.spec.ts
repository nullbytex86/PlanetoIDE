/// <reference lib="dom" />
import { expect, test } from './app'

const ACTIVITIES = [
  'Search',
  'Source Control',
  'To Do',
  'Skills',
  'Run and Debug',
  'Extensions',
  'Account',
  'Settings',
  'Explorer',
  'Vibe & Project Hub',
]

test('every activity and hub entry changes what is shown', async ({
  planeto: { page, errors },
}) => {
  const bar = page.getByRole('navigation', { name: 'Activity Bar' })
  await expect(bar.getByRole('button')).toHaveCount(ACTIVITIES.length)
  // Explorer is the default active activity; start by switching to Search.
  await expect(bar.getByRole('button', { name: 'Explorer', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  for (const name of ACTIVITIES) {
    const button = bar.getByRole('button', { name, exact: true })
    await button.click()
    await expect(button).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('#primary-sidebar h2')).toHaveText(name)
  }
  const sidebar = page.locator('#primary-sidebar')
  const heading = (name: string) => sidebar.getByRole('heading', { level: 3, name, exact: true })
  for (const [name, content] of [
    ['Prompts', sidebar.getByText('No prompts yet', { exact: true })],
    ['Palettes & Assets', heading('Palettes & Assets')],
    ['AI Memories', heading('AI Memories')],
    ['Triggers', heading('Triggers')],
    ['Files', sidebar.getByRole('tree', { name: 'Workspace files' })],
  ] as const) {
    const entry = sidebar.getByRole('button', { name })
    await entry.click()
    await expect(entry).toHaveAttribute('aria-current', 'true')
    await expect(content).toBeVisible()
  }
  expect(errors).toEqual([])
})

test.fixme('buttons are named and every disabled one has a reason', async ({ planeto: { page } }) => {
  await expect(page.getByTestId('editor-ready')).toBeVisible()
  await expect(page.getByTestId('preview-ready')).toBeVisible()
  for (const button of await page.getByRole('button').all()) {
    await expect(button).toHaveAccessibleName(/\S/)
  }

  // No dead disabled buttons in the Top Bar or Live Preview.
  await expect(page.getByRole('banner').locator('button:disabled')).toHaveCount(0)
  await expect(page.locator('[data-region="preview"] button:disabled')).toHaveCount(0)

  // Temporarily unavailable buttons expose aria-disabled and explain why.
  for (const label of ['Back', 'Forward']) {
    const btn = page.getByRole('banner').getByRole('button', { name: label, exact: true })
    await expect(btn).toHaveAttribute('aria-disabled', 'true')
    await expect(btn).toHaveAttribute('aria-description', /No (earlier|later) location/)
  }

  // Expand Vibe Check & Tuning to verify Quick Tweaks reset flow.
  const tuningToggle = page.getByRole('button', { name: 'Vibe Check & Tuning' })
  if ((await tuningToggle.getAttribute('aria-expanded')) === 'false') {
    await tuningToggle.click()
  }
  const reset = page.getByRole('button', { name: 'Reset Quick Tweaks to defaults' })
  await expect(reset).toHaveAttribute('aria-disabled', 'true')
  await page.locator('#right-sidebar input[type="range"]').first().press('ArrowRight')
  await expect(reset).toHaveAttribute('aria-disabled', 'false')
  await reset.click()
  await expect(reset).toHaveAttribute('aria-disabled', 'true')

  await page.getByRole('textbox', { name: 'Prompt', exact: true }).fill('hello')
  await expect(page.getByRole('button', { name: 'Send prompt' })).toBeEnabled()
  await expect(page.getByText('Demo', { exact: true }).first()).toBeVisible()
})

test('window controls maximize, restore and minimize the window', async ({
  planeto: { app, page },
}) => {
  const state = () =>
    app.evaluate(({ BrowserWindow }) => {
      const window = BrowserWindow.getAllWindows()[0]
      return { maximized: window?.isMaximized(), minimized: window?.isMinimized() }
    })

  await page.getByRole('button', { name: 'Maximize window' }).click()
  await expect.poll(async () => (await state()).maximized).toBe(true)
  await page.getByRole('button', { name: 'Restore window' }).click()
  await expect.poll(async () => (await state()).maximized).toBe(false)
  await expect(page.getByRole('button', { name: 'Maximize window' })).toBeVisible()
  await page.getByRole('button', { name: 'Minimize window' }).click()
  await expect.poll(async () => (await state()).minimized).toBe(true)
})

test('the close button quits the application', async ({ planeto: { app, page } }) => {
  const closed = app.waitForEvent('close')
  // The window can be gone before the click reports back, which Playwright treats as an error.
  const click = page.getByRole('button', { name: 'Close window' }).click()
  await Promise.all([closed, click.catch(() => undefined)])
})
