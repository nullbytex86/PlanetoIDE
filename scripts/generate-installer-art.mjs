// Renders the NSIS installer artwork from the logo into build/*.bmp, with Electron's Chromium.
import { readFile, writeFile } from 'node:fs/promises'
import { _electron as electron } from '@playwright/test'

const logo = await readFile('src/renderer/assets/brand/logo-small.svg', 'utf8')
const mark = (size) => logo.replace('<svg', `<svg width="${size}" height="${size}"`)

// Deterministic star field, so that regenerating gives the same picture.
function stars(count, width, height, seed) {
  let state = seed
  const next = () => (state = (state * 48271) % 2147483647) / 2147483647
  return Array.from({ length: count }, () => {
    const x = (next() * width).toFixed(1)
    const y = (next() * height).toFixed(1)
    const radius = (0.35 + next() * 0.7).toFixed(2)
    const opacity = (0.25 + next() * 0.6).toFixed(2)
    return `<circle cx="${x}" cy="${y}" r="${radius}" fill="#c7d2fe" opacity="${opacity}"/>`
  }).join('')
}

const sidebar = `<svg width="164" height="314" viewBox="0 0 164 314" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#0b0d17"/><stop offset="1" stop-color="#17153a"/>
    </linearGradient>
    <radialGradient id="planet" cx="0.35" cy="0.3" r="0.9">
      <stop offset="0" stop-color="#8b7cf6"/><stop offset="0.55" stop-color="#3f37a3"/><stop offset="1" stop-color="#15123a"/>
    </radialGradient>
  </defs>
  <rect width="164" height="314" fill="url(#sky)"/>
  ${stars(70, 164, 250, 7)}
  <circle cx="120" cy="322" r="96" fill="url(#planet)"/>
  <ellipse cx="112" cy="272" rx="128" ry="26" fill="none" stroke="#67e8f9" stroke-opacity="0.45" stroke-width="1.3" transform="rotate(-16 112 272)"/>
</svg>`

const page = (width, height, body) =>
  `<!doctype html><html><body style="margin:0;width:${width}px;height:${height}px;overflow:hidden;background:#0b0d17;font-family:'Segoe UI',sans-serif;color:#e8eaf6">${body}</body></html>`

const images = [
  {
    file: 'build/installerSidebar.bmp',
    width: 164,
    height: 314,
    body: `${sidebar}<div style="position:absolute;top:34px;left:0;width:164px;display:flex;flex-direction:column;align-items:center;gap:12px">${mark(72)}<div style="font-size:19px;font-weight:600">PlanetoIDE</div></div>`,
  },
  {
    file: 'build/installerHeader.bmp',
    width: 150,
    height: 57,
    body: `<svg style="position:absolute" width="150" height="57">${stars(22, 150, 57, 11)}</svg><div style="position:absolute;right:10px;top:8px">${mark(41)}</div>`,
  },
]

/** 24-bit bottom-up BMP from the BGRA pixels Electron returns. */
function bmp(pixels, width, height) {
  const row = Math.ceil((width * 3) / 4) * 4
  const data = Buffer.alloc(54 + row * height)
  data.write('BM', 0)
  data.writeUInt32LE(data.length, 2)
  data.writeUInt32LE(54, 10)
  data.writeUInt32LE(40, 14)
  data.writeInt32LE(width, 18)
  data.writeInt32LE(height, 22)
  data.writeUInt16LE(1, 26)
  data.writeUInt16LE(24, 28)
  data.writeUInt32LE(row * height, 34)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const from = (y * width + x) * 4
      pixels.copy(data, 54 + (height - 1 - y) * row + x * 3, from, from + 3)
    }
  }
  return data
}

const app = await electron.launch({ args: ['--no-sandbox', '--force-device-scale-factor=1'] })
try {
  for (const { file, width, height, body } of images) {
    const url = `data:text/html;charset=utf-8,${encodeURIComponent(page(width, height, body))}`
    const pixels = await app.evaluate(
      async ({ BrowserWindow }, { url, width, height }) => {
        const win = new BrowserWindow({
          width,
          height,
          show: false,
          frame: false,
          useContentSize: true,
          webPreferences: { offscreen: true },
        })
        await win.loadURL(url)
        await new Promise((resolve) => setTimeout(resolve, 300))
        const image = await win.webContents.capturePage()
        win.destroy()
        return image.resize({ width, height }).toBitmap().toString('base64')
      },
      { url, width, height },
    )
    await writeFile(file, bmp(Buffer.from(pixels, 'base64'), width, height))
    console.log('wrote', file)
  }
} finally {
  await app.close()
}
