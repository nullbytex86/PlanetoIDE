/** What `planeto <path>` or "Open in PlanetoIDE" asked to open. Pure module (no electron). */
import { statSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

export interface LaunchRequest {
  readonly argv: readonly string[]
  readonly cwd: string
}

/**
 * The folder named by the last path argument; a file stands for its folder. `skip` is the number of
 * leading arguments that belong to the executable.
 */
export function requestedFolder({ argv, cwd }: LaunchRequest, skip: number): string | null {
  // Switches are dropped first: tools insert them between the executable and its arguments.
  const paths = argv.filter((argument) => argument !== '' && !argument.startsWith('-')).slice(skip)
  for (const argument of paths.reverse()) {
    // `"C:\"` reaches a Windows program as `C:"`.
    const path = resolve(cwd, argument.replace(/"$/, '\\'))
    try {
      return statSync(path).isDirectory() ? path : dirname(path)
    } catch {
      // Not a path.
    }
  }
  return null
}
