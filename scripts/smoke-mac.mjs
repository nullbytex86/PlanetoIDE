/**
 * Checks a packaged macOS app: a terminal starts inside it, and the app itself keeps running.
 * Usage: node scripts/smoke-mac.mjs dist/mac-arm64/PlanetoIDE.app
 */
import { execFileSync, spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const app = resolve(process.argv[2] ?? 'dist/mac-arm64/PlanetoIDE.app')
const program = join(app, 'Contents', 'MacOS', 'PlanetoIDE')
const ALIVE_MS = 20_000

const terminal = `
  const pty = require(${JSON.stringify(join(app, 'Contents/Resources/app.asar/node_modules/node-pty'))})
  let output = ''
  const shell = pty.spawn('/bin/zsh', ['-c', 'echo terminal-$((40 + 2))'], { cols: 80, rows: 24 })
  shell.onData((data) => (output += data))
  shell.onExit(() => {
    console.log(output.trim())
    process.exit(output.includes('terminal-42') ? 0 : 1)
  })
`
execFileSync(program, ['-e', terminal], {
  env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
  stdio: 'inherit',
  timeout: 60_000,
})

const profile = mkdtempSync(join(tmpdir(), 'planeto-smoke-'))
const child = spawn(program, [`--user-data-dir=${profile}`], { stdio: 'inherit' })
const ended = await new Promise((done) => {
  child.once('error', (error) => done(String(error)))
  child.once('exit', (code, signal) => done(`exit ${code ?? signal}`))
  setTimeout(() => done(null), ALIVE_MS)
})
if (ended !== null) {
  console.error(`smoke-mac: the app did not keep running (${ended})`)
  process.exit(1)
}
child.removeAllListeners('exit')
const gone = new Promise((done) => child.once('exit', done))
child.kill('SIGKILL')
await gone
rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
console.log('smoke-mac: the terminal and the app work')
