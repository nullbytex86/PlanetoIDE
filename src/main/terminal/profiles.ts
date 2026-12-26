/**
 * The shells offered on Windows (macOS: `posix-profiles.ts`). Executables are absolute paths chosen here, never from the
 * open folder. Pure module: the file system and the WSL probe are passed in.
 */
import { win32 } from 'node:path'
import type { TerminalProfileId } from '@shared/terminal'

export interface ResolvedProfile {
  readonly id: TerminalProfileId
  readonly label: string
  readonly isDefault: boolean
  readonly file: string
  readonly args: readonly string[]
}

export interface ProfilePorts {
  readonly env: Readonly<Record<string, string | undefined>>
  readonly isFile: (path: string) => boolean
  /** Runs `wsl.exe -l -q`; `true` only if it succeeds and names a distribution. */
  readonly probeWsl: (file: string) => Promise<boolean>
}

/** `wsl.exe` writes UTF-16LE. */
export function hasWslDistribution(output: Buffer): boolean {
  return output
    .toString('utf16le')
    .split(/\r?\n/)
    .some((line) => line.replaceAll('\0', '').replaceAll('\ufeff', '').trim() !== '')
}

function variable(env: ProfilePorts['env'], name: string): string | undefined {
  const wanted = name.toLowerCase()
  const key = Object.keys(env).find((candidate) => candidate.toLowerCase() === wanted)
  return key === undefined ? undefined : env[key]
}

/** Drive-letter paths only: no relative, rooted-without-drive or UNC entries. */
const LOCAL_ABSOLUTE = /^[a-zA-Z]:[\\/]/

function isInside(root: string, path: string): boolean {
  const relative = win32.relative(root, path)
  return (
    relative === '' ||
    (relative !== '..' && !relative.startsWith('..\\') && !win32.isAbsolute(relative))
  )
}

function findPwsh(ports: ProfilePorts, root: string): string | undefined {
  const programFiles = ['ProgramW6432', 'ProgramFiles', 'ProgramFiles(x86)']
    .map((name) => variable(ports.env, name))
    .filter((directory) => directory !== undefined)
    .map((directory) => win32.join(directory, 'PowerShell', '7'))
  const fromPath = (variable(ports.env, 'PATH') ?? '')
    .split(';')
    .map((entry) => entry.trim().replace(/^"(.*)"$/, '$1'))

  return [...programFiles, ...fromPath]
    .filter((directory) => LOCAL_ABSOLUTE.test(directory) && !isInside(root, directory))
    .map((directory) => win32.join(directory, 'pwsh.exe'))
    .find((file) => ports.isFile(file))
}

export function createProfileDetector(ports: ProfilePorts) {
  /** The WSL answer is kept until the app quits. */
  let wsl: Promise<boolean> | undefined

  return async function detect(root: string): Promise<readonly ResolvedProfile[]> {
    const systemRoot = variable(ports.env, 'SystemRoot') ?? 'C:\\Windows'
    const system32 = win32.join(systemRoot, 'System32')
    const found: Omit<ResolvedProfile, 'isDefault'>[] = []

    const powershell = win32.join(system32, 'WindowsPowerShell', 'v1.0', 'powershell.exe')
    if (ports.isFile(powershell)) {
      found.push({
        id: 'powershell',
        label: 'Windows PowerShell',
        file: powershell,
        args: ['-NoLogo'],
      })
    }
    const pwsh = findPwsh(ports, root)
    if (pwsh !== undefined) {
      found.push({ id: 'pwsh', label: 'PowerShell', file: pwsh, args: ['-NoLogo'] })
    }
    const cmd = win32.join(system32, 'cmd.exe')
    if (ports.isFile(cmd)) {
      found.push({ id: 'cmd', label: 'Command Prompt', file: cmd, args: [] })
    }
    const wslFile = win32.join(system32, 'wsl.exe')
    if (ports.isFile(wslFile)) {
      wsl ??= ports.probeWsl(wslFile).catch(() => false)
      if (await wsl) found.push({ id: 'wsl', label: 'WSL', file: wslFile, args: ['--cd', root] })
    }

    // PowerShell is listed first; without it the first shell that exists is the default.
    return found.map((profile, index) => ({ ...profile, isDefault: index === 0 }))
  }
}
