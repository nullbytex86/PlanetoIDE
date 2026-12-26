/**
 * The shells offered on macOS. Like `profiles.ts`: absolute paths chosen here, never from the open
 * folder, and the file system is passed in.
 */
import { posix } from 'node:path'
import type { ProfilePorts, ResolvedProfile } from './profiles'

const SHELLS = [
  {
    id: 'zsh',
    label: 'zsh',
    files: ['/bin/zsh', '/opt/homebrew/bin/zsh', '/usr/local/bin/zsh'],
  },
  {
    id: 'bash',
    label: 'bash',
    files: ['/bin/bash', '/opt/homebrew/bin/bash', '/usr/local/bin/bash'],
  },
  {
    id: 'fish',
    label: 'fish',
    files: ['/opt/homebrew/bin/fish', '/usr/local/bin/fish'],
  },
] as const

/** Login shells, as in Terminal.app: macOS sets the PATH in the login files. */
const LOGIN_ARGS = ['-l'] as const

function isInside(root: string, path: string): boolean {
  const relative = posix.relative(root, path)
  return relative === '' || (relative !== '..' && !relative.startsWith('../'))
}

export function createPosixProfileDetector(ports: Pick<ProfilePorts, 'env' | 'isFile'>) {
  return function detect(root: string): Promise<readonly ResolvedProfile[]> {
    const own = ports.env.SHELL
    const usable = (file: string) =>
      posix.isAbsolute(file) && !isInside(root, file) && ports.isFile(file)

    const found = SHELLS.flatMap(({ id, label, files }) => {
      // The user's login shell wins over the other copies of the same shell.
      const preferred = own !== undefined && posix.basename(own) === id ? [own] : []
      const file = [...preferred, ...files].find(usable)
      return file === undefined ? [] : [{ id, label, file, args: LOGIN_ARGS }]
    })

    const login = found.findIndex(({ file }) => file === own)
    return Promise.resolve(
      found.map((profile, index) => ({ ...profile, isDefault: index === Math.max(login, 0) })),
    )
  }
}
