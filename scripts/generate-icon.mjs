import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { _electron as electron } from '@playwright/test'

// Render logo-small.svg at 256x256 using Electron's Chromium (guaranteed installed).
const svg = await readFile('src/renderer/assets/brand/logo-small.svg', 'utf8')
const html = `<!doctype html><html><body style="margin:0;background:transparent;display:flex;align-items:center;justify-content:center;width:256px;height:256px">${svg.replace('<svg', '<svg width="240" height="240"')}</body></html>`
const dataUrl = `data:text/html;charset=utf-8,${encodeURIComponent(html)}`

const app = await electron.launch({ args: ['--no-sandbox'] })
try {
  const png = await app.evaluate(async ({ BrowserWindow }, url) => {
    const win = new BrowserWindow({
      width: 256,
      height: 256,
      show: false,
      transparent: true,
      frame: false,
      webPreferences: { offscreen: true },
    })
    await win.loadURL(url)
    await new Promise((r) => setTimeout(r, 200))
    const image = await win.webContents.capturePage()
    win.destroy()
    return image.toPNG().toString('base64')
  }, dataUrl)

  const buf = Buffer.from(png, 'base64')
  await mkdir('build', { recursive: true })
  await writeFile('build/icon.png', buf)

  const header = Buffer.alloc(22)
  header.writeUInt16LE(0, 0)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(1, 4)
  header.writeUInt8(0, 6)
  header.writeUInt8(0, 7)
  header.writeUInt8(0, 8)
  header.writeUInt8(0, 9)
  header.writeUInt16LE(1, 10)
  header.writeUInt16LE(32, 12)
  header.writeUInt32LE(buf.length, 14)
  header.writeUInt32LE(22, 18)
  await writeFile('build/icon.ico', Buffer.concat([header, buf]))
  console.log('ICON_GENERATED', buf.length)
} finally {
  await app.close()
}
