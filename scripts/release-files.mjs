// Gathers the files of a Windows release from dist/ into release/, checks that they belong
// together and writes their SHA-256 checksums. The release workflow runs this; it can also be
// run locally after `npm run package:win`. Usage: node scripts/release-files.mjs [version]
import { createHash } from 'node:crypto'
import { copyFileSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'

const version = process.argv[2] ?? JSON.parse(readFileSync('package.json', 'utf8')).version
const installer = `PlanetoIDE-Setup-${version}.exe`
const blockmap = `${installer}.blockmap`
// The GitHub provider writes latest.yml for prereleases too, and the updater falls back to it.
const manifest = 'latest.yml'
const names = [installer, blockmap, manifest]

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

// What the updater reads must describe the installer that is uploaded next to it.
const yml = readFileSync(`release/${manifest}`, 'utf8')
const field = (pattern) => pattern.exec(yml)?.[1]?.trim()
const bytes = readFileSync(`release/${installer}`)
const sha512 = createHash('sha512').update(bytes).digest('base64')

if (field(/^version: (.+)$/m) !== version) fail(`${manifest} is not for version ${version}`)
if (field(/^path: (.+)$/m) !== installer) fail(`${manifest} does not point at ${installer}`)
if (field(/^sha512: (.+)$/m) !== sha512) fail(`${manifest} has a different SHA-512`)
if (Number(field(/^\s+size: (\d+)$/m)) !== statSync(`release/${installer}`).size) {
  fail(`${manifest} has a different size`)
}

// The blockmap (gzipped JSON) lists the blocks of the whole installer.
const map = JSON.parse(gunzipSync(readFileSync(`release/${blockmap}`)).toString('utf8'))
const mapped = map.files[0].sizes.reduce((sum, size) => sum + size, 0)
if (mapped !== bytes.length) fail(`${blockmap} covers ${mapped} of ${bytes.length} bytes`)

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
