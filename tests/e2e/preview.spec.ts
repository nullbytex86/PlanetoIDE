/// <reference lib="dom" />
import type { Frame, Page } from '@playwright/test'
import { expect, test } from './app'

const FRAME_TITLE = 'PlanetoIDE Live Preview'
/** The host flags a silent preview after 5 s; every observation window has to outlast that. */
const BEYOND_WATCHDOG_MS = 6500

const stage = (page: Page) => page.locator('[data-region="preview"]')
const iframe = (page: Page) => page.locator(`iframe[title="${FRAME_TITLE}"]`)
const chip = (page: Page) => stage(page).getByRole('status')

async function previewFrame(page: Page): Promise<Frame> {
  const handle = await iframe(page).elementHandle()
  const frame = await handle?.contentFrame()
  if (!frame) throw new Error('The preview frame is not available')
  return frame
}

async function expectRunning(page: Page): Promise<void> {
  await expect(page.getByTestId('preview-ready')).toBeVisible()
  await expect(chip(page)).toHaveText('Live Vibe Render')
  await expect(page.getByTestId('preview-fps')).toHaveText(/^[1-9]\d* FPS$/)
}

test.fixme('editor and preview become ready and report a measured frame rate', async ({
  planeto: { page, errors },
}) => {
  await expect(page.getByTestId('editor-ready')).toBeVisible()
  await expectRunning(page)
  await expect(page.getByRole('contentinfo', { name: 'Status Bar' })).toContainText(
    /Preview: [1-9]\d* FPS/,
  )
  await expect(page.locator('#right-sidebar')).toContainText(/[1-9]\d* FPS/)
  expect(errors).toEqual([])
})

test.fixme('sizes the preview canvas to the frame, also after a viewport change', async ({
  planeto: { page },
}) => {
  await expectRunning(page)
  const frame = await previewFrame(page)
  const measure = async () => {
    const host = await iframe(page).evaluate((element: HTMLIFrameElement) => ({
      width: element.clientWidth,
      height: element.clientHeight,
    }))
    const canvas = await frame.locator('#stage').evaluate((element: HTMLCanvasElement) => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2)
      return {
        client: { width: element.clientWidth, height: element.clientHeight },
        expectedBuffer: {
          width: Math.round(element.clientWidth * ratio),
          height: Math.round(element.clientHeight * ratio),
        },
        buffer: { width: element.width, height: element.height },
      }
    })
    return { host, ...canvas }
  }
  const expectMatching = () =>
    expect(async () => {
      const { host, client, buffer, expectedBuffer } = await measure()
      expect(client.width).toBeGreaterThan(100)
      expect(client.height).toBeGreaterThan(50)
      expect(client).toEqual(host)
      expect(buffer).toEqual(expectedBuffer)
    }).toPass()

  await expectMatching()
  const responsive = (await measure()).client
  await page.getByRole('button', { name: 'Mobile viewport' }).click()
  await expect.poll(async () => (await measure()).client).not.toEqual(responsive)
  await expectMatching()
})

test.fixme('isolates the live preview frame from the application', async ({ planeto: { app, page } }) => {
  await expectRunning(page)
  await expect(iframe(page)).toHaveAttribute('sandbox', 'allow-scripts')
  await expect(iframe(page)).toHaveAttribute('referrerpolicy', 'no-referrer')

  const frame = await previewFrame(page)
  expect(frame.url()).toMatch(/^planeto-preview:\/\/retro-orbitals\/index\.html\?instance=/)

  const inside = await frame.evaluate(() => {
    const reaches = (read: () => unknown): boolean => {
      try {
        read()
        return true
      } catch {
        return false
      }
    }
    return {
      origin: window.origin,
      globals: ['planeto', 'require', 'process', 'module', 'Buffer'].filter(
        (name) => typeof (window as unknown as Record<string, unknown>)[name] !== 'undefined',
      ),
      parentDocument: reaches(() => window.parent.document.title),
      popup: reaches(() => window.open('https://example.invalid/') ?? fail()),
    }
    function fail(): never {
      throw new Error('blocked')
    }
  })
  expect(inside).toEqual({ origin: 'null', globals: [], parentDocument: false, popup: false })

  // The request has to be stopped by the policy, not merely fail for lack of a server.
  const network = await frame.evaluate(async () => {
    const violation = new Promise<string>((resolve) => {
      document.addEventListener(
        'securitypolicyviolation',
        (event) => resolve(event.effectiveDirective),
        { once: true },
      )
    })
    const fetched = await fetch('https://example.invalid/').then(
      () => true,
      () => false,
    )
    return { fetched, directive: await violation }
  })
  expect(network).toEqual({ fetched: false, directive: 'connect-src' })

  await frame.evaluate(() => {
    try {
      if (window.top) window.top.location.href = 'https://example.invalid/top'
    } catch {
      // A SecurityError is one of the two ways the sandbox refuses this.
    }
  })
  // Observed from the main process, which stays usable even if the page were navigating.
  const host = () =>
    app.evaluate(async ({ BrowserWindow }) => {
      const contents = BrowserWindow.getAllWindows()[0]?.webContents
      return {
        url: contents?.getURL(),
        loading: contents?.isLoadingMainFrame(),
        ready: (await contents?.executeJavaScript(
          `document.querySelector('[data-testid="workbench-ready"]') !== null`,
        )) as boolean,
        windows: BrowserWindow.getAllWindows().length,
      }
    })
  expect(await host()).toEqual({
    url: 'app://renderer/index.html',
    loading: false,
    ready: true,
    windows: 1,
  })
  await expectRunning(page)
  expect(frame.url()).toMatch(/^planeto-preview:/)
})

test.fixme('keeps a healthy preview free of "Not responding" through pause, hide and maximize', async ({
  planeto: { page, errors },
}) => {
  test.setTimeout(150_000)
  await expectRunning(page)
  // Records even a momentary appearance, which a check after each wait would miss.
  await page.evaluate(() => {
    const look = () => {
      if (document.body.textContent?.includes('Not responding')) {
        document.body.dataset['sawUnresponsive'] = 'true'
      }
    }
    new MutationObserver(look).observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
    })
    look()
  })
  // The time window is what is under test here.
  const outlastWatchdog = () => page.waitForTimeout(BEYOND_WATCHDOG_MS)
  const previewToggle = page
    .getByRole('group', { name: 'Layout' })
    .getByRole('button', { name: 'Live Preview', exact: true })

  await outlastWatchdog()
  await expectRunning(page)

  await page.getByRole('button', { name: 'Pause preview' }).click()
  await expect(chip(page)).toHaveText('Paused')
  await outlastWatchdog()
  await expect(chip(page)).toHaveText('Paused')
  await expect(page.getByTestId('preview-fps')).toHaveText('Paused')
  await page.getByRole('button', { name: 'Resume preview' }).click()
  await outlastWatchdog()
  await expectRunning(page)

  await previewToggle.click()
  await expect(stage(page)).toBeHidden()
  await outlastWatchdog()
  await previewToggle.click()
  await expectRunning(page)
  await outlastWatchdog()
  await expectRunning(page)

  await page.getByRole('button', { name: 'Maximize Live Preview' }).click()
  await outlastWatchdog()
  await expectRunning(page)
  await page.getByRole('button', { name: 'Restore Live Preview' }).click()
  await outlastWatchdog()
  await expectRunning(page)

  // Maximizing another panel hides the preview.
  await page.getByRole('button', { name: 'Maximize Flow Canvas' }).click()
  await expect(stage(page)).toBeHidden()
  await outlastWatchdog()
  await page.getByRole('button', { name: 'Restore Flow Canvas' }).click()
  await outlastWatchdog()
  await expectRunning(page)

  await expect(page.locator('body')).not.toHaveAttribute('data-saw-unresponsive', 'true')
  expect(errors).toEqual([])
})

test.fixme('flags a preview that stops reporting and recovers on reload', async ({
  planeto: { page },
}) => {
  await expectRunning(page)
  const frame = await previewFrame(page)
  // Stalls the frame loop of this one document, so it sends no further samples.
  await frame.evaluate(() => {
    window.requestAnimationFrame = () => 0
  })

  await expect(chip(page)).toHaveText('Not responding. Reload the preview.', { timeout: 12_000 })
  await expect(page.getByTestId('preview-ready')).toHaveCount(0)
  await expect(page.getByTestId('preview-fps')).not.toHaveText(/\d+ FPS/)
  await expect(page.locator('#right-sidebar')).toContainText('Not responding')

  await page.getByRole('button', { name: 'Reload preview' }).click()
  await expectRunning(page)
})
