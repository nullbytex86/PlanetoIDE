/// <reference lib="dom" />
import { readFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import {
  _electron as electron,
  expect,
  test as base,
  type ElectronApplication,
  type Page,
} from '@playwright/test'

const root = resolve(import.meta.dirname, '..', '..')

export const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
  version: string
}

export interface RunningApp {
  readonly app: ElectronApplication
  readonly page: Page
  /** Console errors and uncaught exceptions of the renderer since the window was obtained. */
  readonly errors: string[]
}

/** Attaches the first bundled skill to the AI composer, which is shown once it has context. */
export async function attachSkill(page: Page): Promise<void> {
  await page
    .getByRole('navigation', { name: 'Activity Bar' })
    .getByRole('button', { name: 'Skills', exact: true })
    .click()
  const sidebar = page.locator('#primary-sidebar')
  await sidebar.getByRole('button', { name: 'Install' }).first().click()
  await sidebar.getByRole('tab', { name: /Installed/ }).click()
  await sidebar.getByRole('button', { name: 'Use in AI' }).first().click()
}

export const createProfile = (): Promise<string> => mkdtemp(join(tmpdir(), 'planeto-e2e-'))

export const removeProfile = (profile: string): Promise<void> =>
  rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })

export async function setContentSize(
  { app, page }: Pick<RunningApp, 'app' | 'page'>,
  width: number,
  height: number,
): Promise<void> {
  await app.evaluate(
    ({ BrowserWindow }, size) => {
      BrowserWindow.getAllWindows()[0]?.setContentSize(size.width, size.height)
    },
    { width, height },
  )
  await expect
    .poll(() => page.evaluate(() => ({ width: window.innerWidth, height: window.innerHeight })))
    .toEqual({ width, height })
  // Let React's `resize` subscribers (useAutoPanelSize, setViewportWidth) commit the new sizes.
  await page.evaluate(
    () =>
      new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
  )
}

export async function launch(profile: string, driver = electron): Promise<RunningApp> {
  // PLANETO_E2E_EXE runs the same scenarios against a packaged build (dist\win-unpacked).
  const packaged = process.env['PLANETO_E2E_EXE']
  const flags = [`--user-data-dir=${profile}`, '--force-device-scale-factor=1']
  const app = await driver.launch(
    packaged ? { executablePath: packaged, args: flags } : { args: [root, ...flags] },
  )
  try {
    const page = await app.firstWindow()
    const errors: string[] = []
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text())
    })
    page.on('pageerror', (error) => errors.push(error.message))
    await page.getByTestId('workbench-ready').waitFor()
    // The window is shown on `ready-to-show`; input sent before that can be disrupted.
    await expect
      .poll(() =>
        app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.isVisible()),
      )
      .toBe(true)
    // Wide enough that no panel is hidden automatically.
    await setContentSize({ app, page }, 1400, 850)
    // The scenarios work with the bottom panel, which a new profile does not show.
    const bottom = page.getByRole('button', { name: 'Bottom Panel', exact: true })
    if ((await bottom.getAttribute('aria-pressed')) !== 'true') await bottom.click()
    return { app, page, errors }
  } catch (error) {
    await app.close()
    throw error
  }
}

/** Each test gets its own application and throwaway profile. */
export const test = base.extend<{ planeto: RunningApp }>({
  planeto: async ({ playwright }, use) => {
    const profile = await createProfile()
    let running: RunningApp | undefined
    try {
      running = await launch(profile, playwright._electron)
      await use(running)
    } finally {
      // A test may already have closed the window, which ends the application.
      await running?.app.close().catch(() => undefined)
      await removeProfile(profile)
    }
  },
})

export { expect }
