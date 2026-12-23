import { join } from 'node:path'

/**
 * The full path of a program that ships with Windows. A bare name is also looked up in the
 * current directory, which may be a folder somebody else filled.
 */
export function system32(...parts: readonly string[]): string {
  return join(process.env['SystemRoot'] ?? 'C:\\Windows', 'System32', ...parts)
}

export function powershellPath(): string {
  return system32('WindowsPowerShell', 'v1.0', 'powershell.exe')
}
