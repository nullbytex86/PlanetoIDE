/**
 * Finding and running `git.exe`. Pure module (no electron). The program is always an absolute path
 * outside the opened folder, started without a shell and with a hardened command line and
 * environment (docs/PHASE4.md section 7).
 */
import { execFile, type ChildProcess } from 'node:child_process'
import { realpath, stat } from 'node:fs/promises'
import { delimiter, dirname, join } from 'node:path'
import { isInsideOrEqual } from '../workspace/path-guard'

export const GIT_TIMEOUT_MS = 30_000
export const GIT_OUTPUT_BYTES = 32 * 1024 * 1024

/** `safe.bareRepository` of the hardening flags exists from this version on. */
const MINIMUM_VERSION = [2, 38] as const

export type GitFailureReason = 'timeout' | 'overflow' | 'start' | 'aborted'

/** The command did not run to completion; there is no partial result. */
export class GitFailure extends Error {
  constructor(readonly reason: GitFailureReason) {
    super(`git: ${reason}`)
    this.name = 'GitFailure'
  }
}

export interface GitOutput {
  readonly code: number
  readonly stdout: Buffer
  /** For classifying only: never show it, it may contain absolute paths. */
  readonly stderr: string
}

export interface GitRunOptions {
  readonly cwd: string
  readonly env: NodeJS.ProcessEnv
  readonly input?: string
  readonly maxBytes?: number
  readonly timeoutMs?: number
  readonly signal?: AbortSignal
}

/** Options every command gets, before the subcommand. */
export function globalFlags(emptyDirectory: string): string[] {
  const settings = [
    'core.fsmonitor=false',
    `core.hooksPath=${emptyDirectory}`,
    'core.untrackedCache=false',
    'core.protectNTFS=true',
    'safe.bareRepository=explicit',
    'submodule.recurse=false',
    'log.showSignature=false',
    'commit.gpgSign=false',
    'gc.auto=0',
    'maintenance.auto=false',
    'core.quotePath=false',
  ]
  return ['--no-pager', '--literal-pathspecs', ...settings.flatMap((setting) => ['-c', setting])]
}

/** The inherited environment without anything that redirects Git, plus the hardening variables. */
export function gitEnvironment(
  inherited: NodeJS.ProcessEnv,
  directory: string,
  extra: NodeJS.ProcessEnv = {},
): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {}
  for (const [name, value] of Object.entries(inherited)) {
    const upper = name.toUpperCase()
    if (upper.startsWith('GIT_') || upper === 'SSH_ASKPASS') continue
    env[name] = value
  }
  return {
    ...env,
    GIT_TERMINAL_PROMPT: '0',
    GIT_OPTIONAL_LOCKS: '0',
    GIT_NO_LAZY_FETCH: '1',
    GIT_ALLOW_PROTOCOL: 'none',
    GIT_LFS_SKIP_SMUDGE: '1',
    GIT_CEILING_DIRECTORIES: dirname(directory),
    GIT_EDITOR: 'true',
    LC_ALL: 'C',
    ...extra,
  }
}

/** `git.exe` on Windows starts the real program as a child: the whole tree has to go. */
function killTree(child: ChildProcess): void {
  const systemRoot = process.env['SystemRoot']
  if (process.platform !== 'win32' || systemRoot === undefined || child.pid === undefined) {
    child.kill()
    return
  }
  execFile(
    join(systemRoot, 'System32', 'taskkill.exe'),
    ['/pid', String(child.pid), '/t', '/f'],
    { windowsHide: true },
    (error) => {
      if (error) child.kill()
    },
  )
}

/** Resolves also for a non-zero exit code; rejects with `GitFailure` when there is no result. */
export function runGit(
  file: string,
  args: readonly string[],
  options: GitRunOptions,
): Promise<GitOutput> {
  const { cwd, env, input, signal } = options
  const maxBytes = options.maxBytes ?? GIT_OUTPUT_BYTES

  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new GitFailure('aborted'))
      return
    }
    let failed: GitFailureReason | null = null
    let received = 0
    const stop = (reason: GitFailureReason): void => {
      if (failed !== null) return
      failed = reason
      killTree(child)
    }
    const abort = (): void => stop('aborted')

    const child = execFile(
      file,
      [...args],
      // The buffer limit is only a backstop: the counter below stops the whole tree first.
      { cwd, env, encoding: 'buffer', windowsHide: true, maxBuffer: maxBytes + 1024 * 1024 },
      (error, stdout, stderr) => {
        clearTimeout(timer)
        signal?.removeEventListener('abort', abort)
        if (failed !== null) return reject(new GitFailure(failed))
        const code = error === null ? 0 : error.code
        if (typeof code !== 'number') return reject(new GitFailure('start'))
        resolve({ code, stdout, stderr: stderr.toString('utf8') })
      },
    )
    const timer = setTimeout(() => stop('timeout'), options.timeoutMs ?? GIT_TIMEOUT_MS)
    signal?.addEventListener('abort', abort, { once: true })
    child.stdout?.on('data', (chunk: Buffer) => {
      received += chunk.length
      if (received > maxBytes) stop('overflow')
    })
    // Git may exit before reading its input; the exit code says what happened.
    child.stdin?.on('error', () => undefined)
    child.stdin?.end(input ?? '')
  })
}

function environmentValue(env: NodeJS.ProcessEnv, name: string): string | undefined {
  const key = Object.keys(env).find((entry) => entry.toUpperCase() === name.toUpperCase())
  return key === undefined ? undefined : env[key]
}

/** Absolute, and not on a network share. */
function isLocalAbsolute(path: string): boolean {
  if (process.platform !== 'win32') return path.startsWith('/')
  return /^[a-z]:[\\/]/i.test(path)
}

/** Absolute `PATH` entries, then the default install location; never inside the opened folder. */
export async function findGit(env: NodeJS.ProcessEnv, root: string): Promise<string | null> {
  const directories = (environmentValue(env, 'PATH') ?? '')
    .split(delimiter)
    .map((entry) => entry.replaceAll('"', ''))
  const programFiles = environmentValue(env, 'ProgramFiles')
  if (programFiles !== undefined) directories.push(join(programFiles, 'Git', 'cmd'))

  const name = process.platform === 'win32' ? 'git.exe' : 'git'
  for (const directory of directories) {
    if (!isLocalAbsolute(directory) || isInsideOrEqual(join(directory), root)) continue
    try {
      const real = await realpath(join(directory, name))
      if (!isLocalAbsolute(real) || isInsideOrEqual(real, root)) continue
      if ((await stat(real)).isFile()) return real
    } catch {
      // Not there.
    }
  }
  return null
}

export function isSupportedVersion(output: string): boolean {
  const match = /^git version (\d+)\.(\d+)/.exec(output)
  if (!match) return false
  const [major, minor] = [Number(match[1]), Number(match[2])]
  return major > MINIMUM_VERSION[0] || (major === MINIMUM_VERSION[0] && minor >= MINIMUM_VERSION[1])
}
