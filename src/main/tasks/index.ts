import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  EMPTY_TASKS_SNAPSHOT,
  TASKS_INVOKE,
  TASKS_INVOKE_ALLOWLIST,
  TASKS_SCHEMA_VERSION,
  type TasksInvokeMap,
  type TasksSnapshot,
} from '@shared/tasks'
import { failure, success } from '../core/ipc-guard'
import type { ToolDomain } from '../core/tool-domain'

// Far above what the board produces; stops a faulty renderer from filling the disk.
const MAX_TASKS_BYTES = 8 * 1024 * 1024
const isEmpty = (args: readonly unknown[]): args is [] => args.length === 0

function isSnapshot(args: readonly unknown[]): args is [TasksSnapshot] {
  if (args.length !== 1 || typeof args[0] !== 'object' || args[0] === null) return false
  const v = args[0] as Record<string, unknown>
  return (
    v['version'] === TASKS_SCHEMA_VERSION &&
    Array.isArray(v['projects']) &&
    Array.isArray(v['tasks'])
  )
}

export function createTasksDomain(userDataDir: string): ToolDomain<TasksInvokeMap> {
  const filePath = join(userDataDir, 'tasks.json')

  return {
    allowlist: TASKS_INVOKE_ALLOWLIST,
    onWorkspaceClosed: () => undefined,
    validators: {
      [TASKS_INVOKE.load]: isEmpty,
      [TASKS_INVOKE.save]: isSnapshot,
    },
    handlers: {
      [TASKS_INVOKE.load]: async () => {
        try {
          const parsed = JSON.parse(await readFile(filePath, 'utf8')) as TasksSnapshot
          if (
            parsed &&
            parsed.version === TASKS_SCHEMA_VERSION &&
            Array.isArray(parsed.projects) &&
            Array.isArray(parsed.tasks)
          ) {
            return success(parsed)
          }
          return success(EMPTY_TASKS_SNAPSHOT)
        } catch {
          return success(EMPTY_TASKS_SNAPSHOT)
        }
      },
      [TASKS_INVOKE.save]: async (snapshot) => {
        try {
          const json = JSON.stringify(snapshot, null, 2)
          if (Buffer.byteLength(json) > MAX_TASKS_BYTES) {
            return failure('TOO_LARGE', 'Tasks exceed the 8 MB limit.')
          }
          await mkdir(userDataDir, { recursive: true })
          const tmp = `${filePath}.tmp`
          await writeFile(tmp, json, 'utf8')
          await rename(tmp, filePath)
          return success()
        } catch {
          return failure('IO_ERROR', 'Tasks could not be saved to disk.')
        }
      },
    },
  }
}
