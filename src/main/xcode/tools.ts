/** Running the command line tools of Xcode. Always absolute paths and argument lists, no shell. */
import { spawn } from 'node:child_process'
import { stat } from 'node:fs/promises'

export interface ToolRun {
  readonly code: number | null
  readonly stdout: string
  readonly stderr: string
}

export interface ToolOptions {
  readonly cwd?: string
  readonly env?: Readonly<Record<string, string>>
  readonly signal?: AbortSignal
  readonly timeoutMs?: number
}

/** Resolves for any exit code; a program that cannot be started or was ended has `null`. */
export type RunTool = (
  file: string,
  args: readonly string[],
  options?: ToolOptions,
) => Promise<ToolRun>

/** A build may print tens of megabytes; its errors are at the end. */
const KEPT_CHARACTERS = 8 * 1024 * 1024
const DEFAULT_TIMEOUT_MS = 60_000
const EXIT_GRACE_MS = 1000

export const runTool: RunTool = (file, args, options = {}) =>
  new Promise((resolve) => {
    const { cwd, env, signal, timeoutMs = DEFAULT_TIMEOUT_MS } = options
    const output = { stdout: '', stderr: '' }
    const child = spawn(file, args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, ...env },
      timeout: timeoutMs,
      ...(cwd !== undefined && { cwd }),
      ...(signal && { signal }),
    })
    for (const name of ['stdout', 'stderr'] as const) {
      child[name].setEncoding('utf8')
      child[name].on('data', (text: string) => {
        output[name] = (output[name] + text).slice(-KEPT_CHARACTERS)
      })
    }
    // Ended through the signal: the answer waits for the exit, so a next build finds no locks.
    child.on('error', () => {
      if (child.pid === undefined) resolve({ code: null, ...output })
    })
    child.once('close', (code) => resolve({ code, ...output }))
    // A service that the program left running may keep its output open.
    child.once('exit', (code) => {
      setTimeout(() => resolve({ code, ...output }), EXIT_GRACE_MS)
    })
  })

const DEFAULT_XCODE = '/Applications/Xcode.app/Contents/Developer'

/**
 * The developer directory of a full Xcode. `xcodebuild` of a Mac without any tools opens an install
 * dialog, so nothing else runs before this gave an answer. The command line tools may be the
 * selected ones although Xcode is installed.
 */
export async function findDeveloperDirectory(
  run: RunTool = runTool,
  isDirectory: (path: string) => Promise<boolean> = (path) =>
    stat(path).then(
      (entry) => entry.isDirectory(),
      () => false,
    ),
): Promise<string | null> {
  const { code, stdout } = await run('/usr/bin/xcode-select', ['-p'])
  const selected = stdout.trim()
  if (code === 0 && selected.includes('.app/') && (await isDirectory(selected))) return selected
  return (await isDirectory(DEFAULT_XCODE)) ? DEFAULT_XCODE : null
}
