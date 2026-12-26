import { homedir } from 'node:os'
import { join } from 'node:path'

/** Where Antigravity CLI is installed: a running IDE does not see the PATH its installer changed. */
export const antigravityPath = (): string =>
  process.platform === 'win32'
    ? join(process.env['LOCALAPPDATA'] ?? homedir(), 'agy', 'bin', 'agy.exe')
    : join(homedir(), '.local', 'bin', 'agy')
