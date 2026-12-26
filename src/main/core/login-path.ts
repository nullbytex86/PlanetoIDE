/**
 * An app started from Finder or the Dock gets only `/usr/bin:/bin:/usr/sbin:/sbin`, so git from
 * Homebrew, node and the AI CLIs would not be found. The PATH is therefore read once from the
 * user's login shell, as in a terminal.
 */
import { execFile } from 'node:child_process'
import { homedir } from 'node:os'
import { posix } from 'node:path'

const TIMEOUT_MS = 4000
/** Around the answer, because login files may print text of their own. */
const MARK = '__PLANETOIDE_PATH__'
/** Double quotes: fish joins its PATH list with `:` only there. */
const SCRIPT = `printf '%s%s%s' '${MARK}' "$PATH" '${MARK}'`

export function parseLoginPath(output: string): string | null {
  const [, path] = output.split(MARK)
  return path === undefined || path === '' ? null : path
}

/** Absolute entries only, each once, in order of preference. */
export function mergePaths(...paths: readonly (string | null | undefined)[]): string {
  const entries = paths.flatMap((path) => (path ?? '').split(':'))
  return [...new Set(entries.filter((entry) => posix.isAbsolute(entry)))].join(':')
}

/** Where Homebrew and the usual installers put programs, for when the shell gives no answer. */
function usualDirectories(home: string): string {
  return ['/opt/homebrew/bin', '/usr/local/bin', posix.join(home, '.local/bin')].join(':')
}

function readLoginPath(shell: string, home: string): Promise<string | null> {
  return new Promise((resolve) => {
    const child = execFile(
      shell,
      ['-ilc', SCRIPT],
      { cwd: home, timeout: TIMEOUT_MS, killSignal: 'SIGKILL', maxBuffer: 1024 * 1024 },
      // Login files may end with an error and the PATH still be right.
      (_error, stdout) => resolve(parseLoginPath(stdout)),
    )
    child.stdin?.end()
  })
}

/** Completes `process.env` on macOS; does nothing elsewhere. Never rejects. */
export async function applyLoginPath(
  env: Record<string, string | undefined> = process.env,
  platform: NodeJS.Platform = process.platform,
  read: (shell: string, home: string) => Promise<string | null> = readLoginPath,
): Promise<void> {
  if (platform !== 'darwin') return
  // Without it, shells and git show non-ASCII names as escapes.
  env.LANG ??= 'en_US.UTF-8'
  const home = env.HOME ?? homedir()
  const own = env.SHELL
  const shell = own !== undefined && posix.isAbsolute(own) ? own : '/bin/zsh'
  // Started from a terminal: the PATH is already the user's.
  const login = env.TERM === undefined ? await read(shell, home).catch(() => null) : null
  env.PATH = mergePaths(login, env.PATH, usualDirectories(home))
}
