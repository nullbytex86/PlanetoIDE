/** Development only: rebuilds the app from its own source folder. */
import { execFile } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)
const BUILD_TIMEOUT_MS = 5 * 60_000

export async function isPlanetoSourceFolder(root: string): Promise<boolean> {
  try {
    const raw = await readFile(join(root, 'package.json'), 'utf8')
    return (JSON.parse(raw) as { name?: string }).name === 'planetoide'
  } catch {
    return false
  }
}

/** Runs the repository's own build script. Nothing here comes from the renderer. */
export async function runBuild(root: string): Promise<void> {
  const env: Record<string, string | undefined> = { ...process.env }
  delete env['ELECTRON_RUN_AS_NODE']
  // Node refuses to spawn `npm.cmd` directly (EINVAL), so Windows goes through cmd.exe.
  const [file, args]: [string, string[]] =
    process.platform === 'win32'
      ? [process.env['ComSpec'] ?? 'cmd.exe', ['/d', '/s', '/c', 'npm run build']]
      : ['npm', ['run', 'build']]
  try {
    await execFileAsync(file, args, {
      cwd: root,
      env,
      timeout: BUILD_TIMEOUT_MS,
      maxBuffer: 16 * 1024 * 1024,
      windowsHide: true,
    })
  } catch (error) {
    const { stderr, stdout, message } = error as Error & { stderr?: string; stdout?: string }
    throw new Error((stderr?.trim() || stdout?.trim() || message).slice(-600), { cause: error })
  }
}
