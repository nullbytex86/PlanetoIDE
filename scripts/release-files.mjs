// Gathers the files of a release from dist/ into release/, checks that they belong together and
// writes their SHA-256 checksums. The release workflow runs this; it can also be run locally
// after `npm run package:win` or `npm run package:mac`.
// Usage: node scripts/release-files.mjs [version] [--mac]
import { createHash } from 'node:crypto'
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'

const args = process.argv.slice(2)
const mac = args.includes('--mac')
const version =
  args.find((arg) => !arg.startsWith('--')) ??
  JSON.parse(readFileSync('package.json', 'utf8')).version

const installer = `PlanetoIDE-Setup-${version}.exe`
const blockmap = `${installer}.blockmap`
// What a person or the updater downloads.
const packages = mac
  ? ['arm64', 'x64'].flatMap((arch) =>
      ['dmg', 'zip'].map((extension) => `PlanetoIDE-${version}-${arch}.${extension}`),
    )
  : [installer]
// The GitHub provider writes these for prereleases too, and the updater falls back to them.
const manifest = mac ? 'latest-mac.yml' : 'latest.yml'
const names = [...packages, ...(mac ? [] : [blockmap]), manifest]

function fail(message) {
  console.error(`release-files: ${message}`)
  process.exit(1)
}

rmSync('release', { recursive: true, force: true })
mkdirSync('release')
for (const name of names) {
  try {
    copyFileSync(`dist/${name}`, `release/${name}`)
  } catch {
    fail(`dist/${name} is missing`)
  }
}

// What the updater reads must describe the files that are uploaded next to it.
const yml = readFileSync(`release/${manifest}`, 'utf8')
const field = (pattern) => pattern.exec(yml)?.[1]?.trim()
if (field(/^version: (.+)$/m) !== version) fail(`${manifest} is not for version ${version}`)
if (!packages.includes(field(/^path: (.+)$/m))) fail(`${manifest} points at an unknown file`)

const listed = new Map(
  [...yml.matchAll(/^\s+- url: (.+)\r?\n\s+sha512: (.+)\r?\n\s+size: (\d+)/gm)].map(
    ([, url, sha512, size]) => [url.trim(), { sha512: sha512.trim(), size: Number(size) }],
  ),
)
for (const name of packages) {
  const entry = listed.get(name)
  const bytes = readFileSync(`release/${name}`)
  const sha512 = createHash('sha512').update(bytes).digest('base64')
  if (entry === undefined) fail(`${manifest} does not list ${name}`)
  if (entry.sha512 !== sha512) fail(`${manifest} has a different SHA-512 of ${name}`)
  if (entry.size !== bytes.length) fail(`${manifest} has a different size of ${name}`)
  if (name === field(/^path: (.+)$/m) && field(/^sha512: (.+)$/m) !== sha512) {
    fail(`${manifest} has a different SHA-512`)
  }
}

if (!mac) {
  // The blockmap (gzipped JSON) lists the blocks of the whole installer.
  const map = JSON.parse(gunzipSync(readFileSync(`release/${blockmap}`)).toString('utf8'))
  const mapped = map.files[0].sizes.reduce((sum, size) => sum + size, 0)
  const { size } = listed.get(installer)
  if (mapped !== size) fail(`${blockmap} covers ${mapped} of ${size} bytes`)
}

const sums = [...names]
  .sort()
  .map((name) => {
    const hash = createHash('sha256')
      .update(readFileSync(`release/${name}`))
      .digest('hex')
    return `${hash}  ${name}\n`
  })
  .join('')
writeFileSync('release/SHA256SUMS.txt', sums, 'ascii')

console.log(`release-files: ${version} is consistent\n${sums}`)
