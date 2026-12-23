/** Local log files with size-based rotation. Nothing leaves the machine. Pure module. */
import { appendFileSync, mkdirSync, renameSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { format } from 'node:util'

export const MAX_LOG_BYTES = 1024 * 1024
export const LOG_FILES = 3

export interface Logger {
  info(...values: unknown[]): void
  warn(...values: unknown[]): void
  error(...values: unknown[]): void
}

export function createLogger(
  directory: string,
  name: string,
  maxBytes: number = MAX_LOG_BYTES,
  files: number = LOG_FILES,
): Logger {
  const path = (index: number) =>
    join(directory, index === 0 ? `${name}.log` : `${name}.${index}.log`)

  const rotate = (): void => {
    let size: number
    try {
      size = statSync(path(0)).size
    } catch {
      return
    }
    if (size < maxBytes) return
    rmSync(path(files - 1), { force: true })
    for (let index = files - 2; index >= 0; index--) {
      try {
        renameSync(path(index), path(index + 1))
      } catch {
        // Not there yet.
      }
    }
  }

  const write = (level: string, values: unknown[]): void => {
    try {
      mkdirSync(directory, { recursive: true })
      rotate()
      appendFileSync(path(0), `${new Date().toISOString()} ${level} ${format(...values)}\n`, 'utf8')
    } catch {
      // Logging must never break the app.
    }
  }

  return {
    info: (...values) => write('INFO', values),
    warn: (...values) => write('WARN', values),
    error: (...values) => write('ERROR', values),
  }
}
