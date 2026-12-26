/**
 * Renders build/icon-mac.png: the planet on the rounded tile that icons have on macOS, with the
 * margins of Apple's template (824 of 1024 pixels). electron-builder turns it into an .icns file.
 */
import { readFile, writeFile } from 'node:fs/promises'
import { _electron as electron } from '@playwright/test'

const SIZE = 1024
const svg = await readFile('src/renderer/assets/brand/logo-small.svg', 'utf8')
const tile = `box-sizing:border-box;position:absolute;left:100px;top:100px;width:824px;height:824px;
  border-radius:185px;background:linear-gradient(#2b2740,#14121f);border:4px solid #ffffff1f;
  display:flex;align-items:center;justify-content:center`
const html = `<!doctype html><body style="margin:0;background:transparent;overflow:hidden">
  <div style="${tile}">${svg.replace('<svg', '<svg width="600" height="600"')}</div></body>`

const app = await electron.launch({ args: ['--no-sandbox', '--force-device-scale-factor=1'] })
try {
  const png = await app.evaluate(
    async ({ BrowserWindow }, { url, size }) => {
      const window = new BrowserWindow({
        width: size,
        height: size,
        useContentSize: true,
        show: false,
        transparent: true,
        frame: false,
        enableLargerThanScreen: true,
        webPreferences: { offscreen: true },
      })
      await window.loadURL(url)
      await new Promise((resolve) => setTimeout(resolve, 500))
      const image = await window.webContents.capturePage()
      window.destroy()
      const { width, height } = image.getSize()
      if (width !== size || height !== size) throw new Error(`Rendered ${width}x${height}`)
      return image.toPNG().toString('base64')
    },
    { url: `data:text/html;charset=utf-8,${encodeURIComponent(html)}`, size: SIZE },
  )
  await writeFile('build/icon-mac.png', Buffer.from(png, 'base64'))
  console.log('build/icon-mac.png')
} finally {
  await app.close()
}
