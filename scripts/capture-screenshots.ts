/// <reference lib="dom" />
// DOM types are needed for the callbacks that run inside the page.
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from '@playwright/test'

const SIZES = [
  [1366, 768],
  [1920, 1080],
  [2560, 1440],
  [3440, 1440],
] as const

const root = resolve(import.meta.dirname, '..')
const outDir = join(root, 'artifacts', 'screenshots')
const phase = process.env['PLANETO_PHASE'] ?? 'update1'

async function capture(width: number, height: number): Promise<void> {
  // A throwaway profile keeps the persisted layout of the developer out of the shot.
  const profile = await mkdtemp(join(tmpdir(), 'planeto-shot-'))
  const app = await electron.launch({
    args: [root, `--user-data-dir=${profile}`, '--force-device-scale-factor=1'],
  })
  try {
    const page = await app.firstWindow()
    const errors: string[] = []
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text())
    })
    page.on('pageerror', (error) => errors.push(error.message))

    await app.evaluate(
      ({ BrowserWindow }, size) => {
        const window = BrowserWindow.getAllWindows()[0]
        window?.setMinimumSize(0, 0)
        window?.setContentSize(size.width, size.height)
      },
      { width, height },
    )

    const readSize = () =>
      page.evaluate(() => ({ width: window.innerWidth, height: window.innerHeight }))
    let actual = await readSize()
    let method = 'window'
    if (actual.width !== width || actual.height !== height) {
      // The OS clamps windows to the display; emulate the viewport for larger sizes.
      await page.setViewportSize({ width, height })
      actual = await readSize()
      method = 'emulated viewport'
    }
    if (actual.width !== width || actual.height !== height) {
      throw new Error(`Requested ${width}x${height}, got ${actual.width}x${actual.height}`)
    }

    await page.getByTestId('workbench-ready').waitFor({ state: 'attached' })
    await page.evaluate(() => document.fonts.ready.then(() => undefined))
    if (phase !== '1') {
      await page.getByTestId('editor-ready').waitFor({ state: 'attached' })
      await page.getByTestId('preview-ready').waitFor({ state: 'attached' })
    }
    // Let entry transitions settle and the FPS meter complete a few windows.
    await page.waitForTimeout(2500)

    const file = join(outDir, `phase-${phase}-${width}x${height}.png`)
    await page.screenshot({ path: file })
    console.log(`${file} (${method}), console errors: ${errors.length}`)
    for (const error of errors) console.log(`  ${error}`)
  } finally {
    await app.close()
    await rm(profile, { recursive: true, force: true })
  }
}

await mkdir(outDir, { recursive: true })
for (const [width, height] of SIZES) await capture(width, height)
