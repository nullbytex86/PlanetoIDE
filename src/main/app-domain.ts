import { release } from 'node:os'
import { shell } from 'electron'
import {
  APP_INVOKE,
  APP_INVOKE_ALLOWLIST,
  APP_LINKS,
  BACKUP_LIMITS,
  isBufferBackup,
  type AppInvokeMap,
  type AppLink,
  type BufferBackup,
} from '@shared/app'
import { failure, success } from './core/ipc-guard'
import type { ToolDomain } from './core/tool-domain'
import type { BackupStore } from './workspace/backups'
import type { WorkspaceManager } from './workspace/workspace-manager'

const isEmpty = (args: readonly unknown[]): args is [] => args.length === 0

function areBackups(value: unknown): value is BufferBackup[] {
  if (!Array.isArray(value) || value.length > BACKUP_LIMITS.files) return false
  if (!value.every(isBufferBackup)) return false
  return value.reduce((total, each) => total + each.content.length, 0) <= BACKUP_LIMITS.totalChars
}

const stale = () => failure('STALE_WORKSPACE', 'The folder is no longer open.')

export function createAppDomain(
  workspace: Pick<WorkspaceManager, 'openRequested' | 'folderId'>,
  backups: BackupStore,
): ToolDomain<AppInvokeMap> {
  return {
    allowlist: APP_INVOKE_ALLOWLIST,
    onWorkspaceClosed: () => undefined,
    validators: {
      [APP_INVOKE.loadBackups]: (args): args is [string] =>
        args.length === 1 && typeof args[0] === 'string',
      [APP_INVOKE.saveBackups]: (args): args is [string, BufferBackup[]] =>
        args.length === 2 && typeof args[0] === 'string' && areBackups(args[1]),
      [APP_INVOKE.openRequested]: isEmpty,
      [APP_INVOKE.openLink]: (args): args is [AppLink] =>
        args.length === 1 && typeof args[0] === 'string' && Object.hasOwn(APP_LINKS, args[0]),
      [APP_INVOKE.getSystemInfo]: isEmpty,
    },
    handlers: {
      [APP_INVOKE.loadBackups]: async (workspaceId) => {
        const folder = workspace.folderId(workspaceId)
        return folder === null ? stale() : success(await backups.load(folder))
      },
      [APP_INVOKE.saveBackups]: async (workspaceId, entries) => {
        const folder = workspace.folderId(workspaceId)
        if (folder === null) return stale()
        await backups.save(folder, entries)
        return success()
      },
      [APP_INVOKE.openRequested]: () => workspace.openRequested(),
      [APP_INVOKE.openLink]: async (link) => {
        await shell.openExternal(APP_LINKS[link])
        return success()
      },
      [APP_INVOKE.getSystemInfo]: () =>
        success({
          architecture: process.arch,
          osVersion: process.platform === 'darwin' ? process.getSystemVersion() : release(),
        }),
    },
  }
}
