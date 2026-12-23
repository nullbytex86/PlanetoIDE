/**
 * The bundled TypeScript language server as a child process. Both the server and TypeScript are
 * resolved from the IDE's own dependencies; nothing comes from the opened folder, not even the
 * working directory.
 */
import { spawn, spawnSync } from 'node:child_process'
import { readFileSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import type { Readable, Writable } from 'node:stream'

export interface ServerBundle {
  readonly cli: string
  readonly tsserver: string
  readonly typescriptVersion: string
}

export interface ServerProcess {
  readonly input: Readable
  readonly output: Writable
  /** Called once, also when the process could not be started. */
  onExit(listener: () => void): void
  /** Synchronous; ends the server together with its `tsserver`. */
  kill(): void
}

function isFile(path: string): boolean {
  try {
    return statSync(path).isFile()
  } catch {
    return false
  }
}

/**
 * In a packaged app the server and TypeScript lie beside the archive: another process runs them,
 * and a working directory cannot be inside an archive.
 */
export function unpackedPath(path: string): string {
  return path.replace(/\bapp\.asar(?=[\\/])/, 'app.asar.unpacked')
}

function packageDirectory(name: string): string {
  return unpackedPath(dirname(createRequire(import.meta.url).resolve(`${name}/package.json`)))
}

/**
 * `null` when a part is missing. Checked before the start because the server silently falls back
 * to the project's TypeScript when `tsserver.path` does not exist.
 */
export function resolveServerBundle(locate = packageDirectory): ServerBundle | null {
  try {
    const cli = join(locate('typescript-language-server'), 'lib', 'cli.mjs')
    const typescript = locate('typescript')
    const tsserver = join(typescript, 'lib', 'tsserver.js')
    const manifest: unknown = JSON.parse(readFileSync(join(typescript, 'package.json'), 'utf8'))
    if (typeof manifest !== 'object' || manifest === null || !('version' in manifest)) return null
    const { version } = manifest
    if (typeof version !== 'string' || !isFile(cli) || !isFile(tsserver)) return null
    return { cli, tsserver, typescriptVersion: version }
  } catch {
    return null
  }
}

function systemRoot(): string {
  return process.env.SystemRoot ?? 'C:\\Windows'
}

/** Only what Node needs: no inherited `NODE_OPTIONS`, `NODE_PATH` or secrets. */
function serverEnvironment(): NodeJS.ProcessEnv {
  const root = systemRoot()
  return {
    SystemRoot: root,
    TEMP: process.env.TEMP,
    TMP: process.env.TMP,
    PATH: join(root, 'System32'),
    ELECTRON_RUN_AS_NODE: '1',
  }
}

/** `runtime` is the Electron executable, which behaves as Node with the variable above. */
export function launchServer(bundle: ServerBundle, runtime = process.execPath): ServerProcess {
  const child = spawn(runtime, [bundle.cli, '--stdio'], {
    cwd: dirname(bundle.cli),
    env: serverEnvironment(),
    shell: false,
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'pipe'],
  })
  // Read and dropped: a full pipe would block the server, and its text never reaches the UI.
  child.stderr.resume()

  let hasExited = false
  let listener: (() => void) | null = null
  const exited = (): void => {
    if (hasExited) return
    hasExited = true
    listener?.()
  }
  child.on('exit', exited)
  child.on('error', exited)

  return {
    input: child.stdout,
    output: child.stdin,
    onExit(next) {
      listener = next
      if (hasExited) next()
    },
    kill() {
      if (child.pid === undefined || child.exitCode !== null || child.signalCode !== null) return
      if (process.platform === 'win32') {
        spawnSync(
          join(systemRoot(), 'System32', 'taskkill.exe'),
          ['/pid', String(child.pid), '/t', '/f'],
          { windowsHide: true, timeout: 5000, stdio: 'ignore' },
        )
      }
      child.kill()
    },
  }
}
