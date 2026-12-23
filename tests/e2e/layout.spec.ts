/// <reference lib="dom" />
import type { Locator, Page } from '@playwright/test'
import { createProfile, expect, launch, removeProfile, setContentSize, test } from './app'

const TABS = ['Terminal', 'Problems', 'Output', 'Debug Console', 'AI Logs']

const region = (page: Page, name: string): Locator => page.locator(`[data-region="${name}"]`)
const titleToggle = (page: Page, name: string): Locator =>
  page.getByRole('group', { name: 'Layout' }).getByRole('button', { name, exact: true })
const separator = (page: Page, name: string): Locator =>
  page.getByRole('separator', { name: `Resize ${name}` })

async function size(locator: Locator, dimension: 'width' | 'height'): Promise<number> {
  const box = await locator.boundingBox()
  if (!box) throw new Error('Element is not visible')
  return Math.round(box[dimension])
}

/** Something only the body of that tab shows. */
const TAB_CONTENT: Readonly<Record<string, string>> = {
  Terminal: 'Terminal · Demo',
  Problems: 'Language Services · Preview',
  Output: 'No build or task has run.',
  'Debug Console': 'No debug session is running.',
  'AI Logs': 'No demo runs yet.',
}

/** The editor has its own tabs, so bottom panel queries are scoped to the panel. */
const bottomTabs = (page: Page): Locator =>
  page.getByRole('tablist', { name: 'Bottom panel views' }).getByRole('tab')
const bottomTab = (page: Page, name: string): Locator =>
  page.getByRole('tablist', { name: 'Bottom panel views' }).getByRole('tab', { name })

async function expectSelectedTab(page: Page, name: string): Promise<void> {
  await expect(
    page.getByRole('tablist', { name: 'Bottom panel views' }).getByRole('tab', { selected: true }),
  ).toHaveText(name)
  const panel = page.locator('#bottom-panel').getByRole('tabpanel')
  await expect(panel).toHaveCount(1)
  await expect(panel).toHaveAccessibleName(name)
  await expect(panel).toContainText(TAB_CONTENT[name] ?? name)
}

test.fixme('switches bottom tabs with the mouse, keyboard and shortcut', async ({
  planeto: { page, errors },
}) => {
  await expect(bottomTabs(page)).toHaveText(TABS)
  for (const name of [...TABS].reverse()) {
    await bottomTab(page, name).click()
    await expectSelectedTab(page, name)
  }

  await bottomTab(page, 'Terminal').focus()
  for (const [key, name] of [
    ['ArrowRight', 'Problems'],
    ['End', 'AI Logs'],
    ['ArrowRight', 'Terminal'],
    ['ArrowLeft', 'AI Logs'],
    ['Home', 'Terminal'],
  ] as const) {
    await page.keyboard.press(key)
    await expectSelectedTab(page, name)
    await expect(bottomTab(page, name)).toBeFocused()
  }

  await bottomTab(page, 'Output').click()
  await page.getByRole('button', { name: 'Close Bottom Panel' }).click()
  await page.keyboard.press('Control+Backquote')
  await expectSelectedTab(page, 'Terminal')
  expect(errors).toEqual([])
})

test.fixme('hides and restores every panel', async ({ planeto: { page, errors } }) => {
  for (const [name, id] of [
    ['Primary Sidebar', 'primarySidebar'],
    ['Bottom Panel', 'bottomPanel'],
    ['Live Preview', 'preview'],
    ['Right Sidebar', 'rightSidebar'],
  ] as const) {
    await expect(region(page, id)).toBeVisible()
    await titleToggle(page, name).click()
    await expect(region(page, id)).toBeHidden()
    await expect(titleToggle(page, name)).toHaveAttribute('aria-pressed', 'false')
    await titleToggle(page, name).click()
    await expect(region(page, id)).toBeVisible()
    await expect(titleToggle(page, name)).toHaveAttribute('aria-pressed', 'true')
  }

  for (const [shortcut, id] of [
    ['Control+b', 'primarySidebar'],
    ['Control+j', 'bottomPanel'],
    ['Control+Alt+p', 'preview'],
    ['Control+Alt+b', 'rightSidebar'],
  ] as const) {
    await page.keyboard.press(shortcut)
    await expect(region(page, id)).toBeHidden()
    await page.keyboard.press(shortcut)
    await expect(region(page, id)).toBeVisible()
  }
  expect(errors).toEqual([])
})

test.fixme('moves focus to the toggle when the focused panel is closed', async ({
  planeto: { page },
}) => {
  await page.getByRole('button', { name: 'Close Bottom Panel' }).press('Enter')
  await expect(titleToggle(page, 'Bottom Panel')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(region(page, 'bottomPanel')).toBeVisible()

  await page.getByRole('button', { name: 'Close Live Preview' }).press('Enter')
  await expect(titleToggle(page, 'Live Preview')).toBeFocused()
})

test.fixme('maximizes panels and restores the previous layout', async ({ planeto: { page } }) => {
  const bottom = region(page, 'bottomPanel')
  const height = await size(bottom, 'height')

  await page.getByRole('button', { name: 'Maximize Bottom Panel' }).click()
  await expect(page.locator('#flow-canvas')).toBeHidden()
  expect(await size(bottom, 'height')).toBeGreaterThan(height * 2)
  await page.getByRole('button', { name: 'Restore layout' }).click()
  expect(await size(bottom, 'height')).toBe(height)

  await page.getByRole('button', { name: 'Maximize Flow Canvas' }).click()
  await expect(bottom).toBeHidden()
  await expect(region(page, 'preview')).toBeHidden()
  await page.keyboard.press('Escape')
  await expect(bottom).toBeVisible()
  await expect(region(page, 'preview')).toBeVisible()

  await page.getByRole('button', { name: 'Maximize Live Preview' }).click()
  await expect(page.locator('#flow-canvas')).toBeHidden()
  await page.getByRole('button', { name: 'Restore Live Preview' }).click()
  await expect(page.locator('#flow-canvas')).toBeVisible()
})

test.fixme('resizes panels from the keyboard', async ({ planeto: { page } }) => {
  const sidebar = region(page, 'primarySidebar')
  const handle = separator(page, 'Primary Sidebar')
  await expect(handle).toHaveAttribute('aria-valuenow', '220')
  const maxWidth = Number(await handle.getAttribute('aria-valuemax'))
  await handle.focus()
  for (const [key, width] of [
    ['ArrowRight', 236],
    ['Shift+ArrowRight', 300],
    ['ArrowLeft', 284],
    ['Home', 200],
    ['ArrowLeft', 200],
    ['End', maxWidth],
    ['Enter', 220],
  ] as const) {
    await page.keyboard.press(key)
    await expect(handle).toHaveAttribute('aria-valuenow', String(width))
    expect(await size(sidebar, 'width')).toBe(width)
  }

  const right = region(page, 'rightSidebar')
  await separator(page, 'Right Sidebar').press('ArrowLeft')
  expect(await size(right, 'width')).toBe(316)

  const bottom = region(page, 'bottomPanel')
  await separator(page, 'Bottom Panel').press('ArrowUp')
  expect(await size(bottom, 'height')).toBe(203)
  await separator(page, 'Bottom Panel').press('ArrowDown')
  expect(await size(bottom, 'height')).toBe(187)

  const preview = region(page, 'preview')
  const before = await size(preview, 'width')
  await separator(page, 'Live Preview').press('ArrowLeft')
  await expect(separator(page, 'Live Preview')).toHaveAttribute('aria-valuetext', '52 percent')
  expect(await size(preview, 'width')).toBeGreaterThan(before)
})

test.fixme('resizes with the pointer and cancels a drag with Escape', async ({ planeto: { page } }) => {
  const sidebar = region(page, 'primarySidebar')
  await expect(separator(page, 'Primary Sidebar')).toHaveAttribute('aria-valuenow', '220')
  const box = await separator(page, 'Primary Sidebar').boundingBox()
  if (!box) throw new Error('Separator is not visible')
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2

  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 60, y, { steps: 4 })
  await page.mouse.up()
  await expect.poll(() => size(sidebar, 'width')).toBe(280)

  await page.mouse.move(x + 60, y)
  await page.mouse.down()
  await page.mouse.move(x + 120, y, { steps: 4 })
  await expect.poll(() => size(sidebar, 'width')).toBe(340)
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect.poll(() => size(sidebar, 'width')).toBe(280)
})

test('compacts a narrow window and restores it when widened', async ({
  planeto: { app, page },
}) => {
  await setContentSize({ app, page }, 1100, 850)
  await expect(region(page, 'rightSidebar')).toBeHidden()
  await expect(page.getByRole('contentinfo')).toContainText('Compact layout')
  await titleToggle(page, 'Right Sidebar').click()
  await expect(region(page, 'rightSidebar')).toBeVisible()
  await setContentSize({ app, page }, 1400, 850)
  await expect(page.getByRole('contentinfo')).not.toContainText('Compact layout')
  await expect(region(page, 'rightSidebar')).toBeVisible()
})

test.fixme('switches layout modes, saves Custom Layout, and enters/exits Zen Mode', async ({
  planeto: { page, errors },
}) => {
  const picker = () => page.getByRole('button', { name: /^Layout mode:/ })
  const pickMode = async (label: string) => {
    await picker().click()
    await page
      .getByRole('menu', { name: 'Layout Mode' })
      .getByRole('menuitemradio', { name: label })
      .click()
  }

  await expect(picker()).toHaveAccessibleName('Layout mode: Split View')

  await pickMode('Code Only')
  await expect(region(page, 'primarySidebar')).toBeVisible()
  await expect(region(page, 'bottomPanel')).toBeVisible()
  await expect(region(page, 'preview')).toBeHidden()
  await expect(region(page, 'rightSidebar')).toBeHidden()
  await expect(picker()).toHaveAccessibleName('Layout mode: Code Only')

  await pickMode('Preview Only')
  await expect(region(page, 'preview')).toBeVisible()
  await expect(page.locator('#flow-canvas')).toBeHidden()
  await expect(region(page, 'primarySidebar')).toBeHidden()

  await pickMode('AI Focus')
  await expect(region(page, 'rightSidebar')).toBeVisible()
  await expect(region(page, 'primarySidebar')).toBeHidden()
  await expect(region(page, 'bottomPanel')).toBeHidden()
  await expect(region(page, 'preview')).toBeVisible()

  // Custom layout: hide preview from Split View, save it, switch away, then restore it.
  await pickMode('Split View')
  await titleToggle(page, 'Live Preview').click()
  await expect(picker()).toHaveAccessibleName('Layout mode: Custom (not saved)')
  await picker().click()
  await page
    .getByRole('menu', { name: 'Layout Mode' })
    .getByRole('menuitem', { name: 'Save Current Layout' })
    .click()
  await expect(picker()).toHaveAccessibleName('Layout mode: Custom Layout')

  await pickMode('Split View')
  await expect(region(page, 'preview')).toBeVisible()
  await pickMode('Custom Layout')
  await expect(region(page, 'preview')).toBeHidden()

  // Zen Mode: Alt+Shift+Z hides everything except editor; Escape does not exit Zen.
  await page.keyboard.press('Alt+Shift+Z')
  await expect(page.getByRole('button', { name: 'Exit Zen Mode' })).toBeVisible()
  await expect(region(page, 'primarySidebar')).toBeHidden()
  await expect(region(page, 'rightSidebar')).toBeHidden()
  await expect(region(page, 'bottomPanel')).toBeHidden()
  await expect(page.locator('#flow-canvas')).toBeVisible()

  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: 'Exit Zen Mode' })).toBeVisible()

  await page.getByRole('button', { name: 'Exit Zen Mode' }).click()
  await expect(page.getByRole('button', { name: 'Exit Zen Mode' })).toHaveCount(0)
  await expect(region(page, 'primarySidebar')).toBeVisible()
  await expect(region(page, 'rightSidebar')).toBeVisible()
  await expect(region(page, 'preview')).toBeHidden()

  // Reset Layout restores Split View.
  await picker().click()
  await page
    .getByRole('menu', { name: 'Layout Mode' })
    .getByRole('menuitem', { name: 'Reset Layout' })
    .click()
  await expect(picker()).toHaveAccessibleName('Layout mode: Split View')
  await expect(region(page, 'preview')).toBeVisible()
  expect(errors).toEqual([])
})

test.fixme('migrates a version 1 saved layout on startup', async () => {
  const profile = await createProfile()
  try {
    const first = await launch(profile)
    try {
      await first.page.evaluate(() => {
        localStorage.setItem(
          'planeto.layout',
          JSON.stringify({
            version: 1,
            sizes: { primarySidebar: 236, rightSidebar: 250, bottomPanel: 160, preview: 0.38 },
            visible: {
              primarySidebar: true,
              rightSidebar: false,
              bottomPanel: true,
              preview: true,
            },
            maximized: null,
            activeActivity: 'ai',
            activeBottomTab: 'problems',
          }),
        )
      })
    } finally {
      await first.app.close()
    }

    const second = await launch(profile)
    try {
      const { page, errors } = second
      // `ai` activity migrates to `explorer` and reveals `rightSidebar`.
      await expect(page.locator('#primary-sidebar h2')).toHaveText('Explorer')
      await expect(region(page, 'rightSidebar')).toBeVisible()
      await expectSelectedTab(page, 'Problems')
      // Old default sizes migrate to automatic (220 px at 1400 width).
      expect(await size(region(page, 'primarySidebar'), 'width')).toBe(220)
      expect(errors).toEqual([])
    } finally {
      await second.app.close()
    }
  } finally {
    await removeProfile(profile)
  }
})

test.fixme('keeps the layout across an application restart', async () => {
  const profile = await createProfile()
  try {
    const first = await launch(profile)
    try {
      const { page } = first
      await expect(separator(page, 'Primary Sidebar')).toHaveAttribute('aria-valuenow', '220')
      await separator(page, 'Primary Sidebar').press('Shift+ArrowRight')
      await separator(page, 'Bottom Panel').press('ArrowUp')
      await titleToggle(page, 'Right Sidebar').click()
      await page.getByRole('button', { name: 'Search', exact: true }).click()
      await bottomTab(page, 'Problems').click()
    } finally {
      await first.app.close()
    }

    const second = await launch(profile)
    try {
      const { page, errors } = second
      expect(await size(region(page, 'primarySidebar'), 'width')).toBe(284)
      expect(await size(region(page, 'bottomPanel'), 'height')).toBe(203)
      await expect(region(page, 'rightSidebar')).toBeHidden()
      await expect(page.locator('#primary-sidebar h2')).toHaveText('Search')
      await expectSelectedTab(page, 'Problems')
      expect(errors).toEqual([])
    } finally {
      await second.app.close()
    }
  } finally {
    await removeProfile(profile)
  }
})
