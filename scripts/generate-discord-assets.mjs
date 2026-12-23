// Renders the Discord Rich Presence art (1024x1024 PNG) into build/discord.
// File names are the asset keys used in src/main/discord/activity.ts.
// Usage: node scripts/generate-discord-assets.mjs <path to devicon/icons> (devicon, MIT license)
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { _electron as electron } from '@playwright/test'

const icons = process.argv[2]
if (!icons || !existsSync(icons)) throw new Error('Pass the path to devicon/icons')

// Asset key → devicon folder, where they differ.
const FOLDERS = {
  html: 'html5',
  css: 'css3',
  cpp: 'cplusplus',
  sql: 'azuresqldatabase',
  vue: 'vuejs',
}
const shared = await readFile('src/shared/discord.ts', 'utf8')
const block = /DISCORD_LANGUAGES = \{([\s\S]*?)\}/.exec(shared)?.[1] ?? ''
const languages = [...block.matchAll(/^\s*(\w+):/gm)].map((match) => match[1])
if (languages.length === 0) throw new Error('No languages found')

async function icon(language) {
  const folder = FOLDERS[language] ?? language
  for (const variant of ['original', 'plain', 'original-wordmark', 'plain-wordmark']) {
    const path = join(icons, folder, `${folder}-${variant}.svg`)
    if (existsSync(path)) return readFile(path)
  }
  throw new Error(`No icon for ${language}`)
}

// Too dark for Discord's dark theme: lightness is flipped, hue kept, to a grey that also reads on the light one.
const DARK = new Set(['bash', 'markdown', 'rust', 'yaml'])

const page = (svg, size, filter = 'none') =>
  `data:text/html;base64,${Buffer.from(
    `<!doctype html><body style="margin:0;width:1024px;height:1024px;display:flex;align-items:center;justify-content:center;background:transparent"><img style="width:${size}px;height:${size}px;object-fit:contain;filter:${filter}" src="data:image/svg+xml;base64,${svg.toString('base64')}">`,
  ).toString('base64')}`

const jobs = [['planeto', page(await readFile('src/renderer/assets/brand/logo.svg'), 1000)]]
for (const language of languages) {
  const filter = DARK.has(language) ? 'invert(1) hue-rotate(180deg) brightness(0.75)' : 'none'
  jobs.push([`lang_${language}`, page(await icon(language), 720, filter)])
}

const app = await electron.launch({ args: ['--no-sandbox', '--force-device-scale-factor=1'] })
try {
  await mkdir('build/discord', { recursive: true })
  for (const [name, url] of jobs) {
    const png = await app.evaluate(async ({ BrowserWindow }, target) => {
      const win = new BrowserWindow({
        width: 1024,
        height: 1024,
        useContentSize: true,
        show: false,
        frame: false,
        transparent: true,
        webPreferences: { offscreen: true },
      })
      await win.loadURL(target)
      await new Promise((resolve) => setTimeout(resolve, 200))
      const image = await win.webContents.capturePage()
      win.destroy()
      return image.resize({ width: 1024, height: 1024 }).toPNG().toString('base64')
    }, url)
    await writeFile(`build/discord/${name}.png`, Buffer.from(png, 'base64'))
  }
  console.log('DISCORD_ASSETS_GENERATED', jobs.length)
} finally {
  await app.close()
}
