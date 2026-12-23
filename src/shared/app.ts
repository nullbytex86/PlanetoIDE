/** Application-level requests: folders passed on the command line and the "About" page. */
import type {
  EndOfLine,
  FileVersion,
  OpenedWorkspace,
  OperationResult,
  Unsubscribe,
  WorkspacePath,
} from './types'
import { isWorkspacePath, WORKSPACE_LIMITS } from './workspace-protocol'

export type AppLink = 'repository' | 'issues' | 'documentation' | 'license'

export const APP_LINKS: Record<AppLink, string> = {
  repository: 'https://github.com/nullbytex86/PlanetoIDE',
  issues: 'https://github.com/nullbytex86/PlanetoIDE/issues',
  documentation: 'https://github.com/nullbytex86/PlanetoIDE#readme',
  license: 'https://github.com/nullbytex86/PlanetoIDE/blob/main/LICENSE',
}

export interface SystemInfo {
  readonly architecture: string
  readonly osVersion: string
}

/** An unsaved editor buffer, kept so that it survives a crash. */
export interface BufferBackup {
  readonly path: WorkspacePath
  readonly content: string
  /** Version of the file the edits were made to. */
  readonly baseVersion: FileVersion
  readonly eol: EndOfLine
  readonly hasBom: boolean
}

export const BACKUP_LIMITS = { files: 100, totalChars: 20 * 1024 * 1024 } as const

export function isBufferBackup(value: unknown): value is BufferBackup {
  if (typeof value !== 'object' || value === null) return false
  const { path, content, baseVersion, eol, hasBom } = value as Partial<BufferBackup>
  return (
    isWorkspacePath(path) &&
    typeof content === 'string' &&
    content.length <= WORKSPACE_LIMITS.fileBytes &&
    typeof baseVersion === 'string' &&
    (eol === 'lf' || eol === 'crlf') &&
    typeof hasBom === 'boolean'
  )
}

export const APP_INVOKE = {
  loadBackups: 'app:load-backups',
  saveBackups: 'app:save-backups',
  openRequested: 'app:open-requested',
  openLink: 'app:open-link',
  getSystemInfo: 'app:get-system-info',
} as const

export const APP_EVENT = {
  openRequest: 'app:open-request',
} as const

export const APP_INVOKE_ALLOWLIST = Object.values(APP_INVOKE)

export interface AppInvokeMap {
  [APP_INVOKE.loadBackups]: {
    args: [workspaceId: string]
    result: OperationResult<BufferBackup[]>
  }
  [APP_INVOKE.saveBackups]: {
    args: [workspaceId: string, backups: BufferBackup[]]
    result: OperationResult
  }
  [APP_INVOKE.openRequested]: { args: []; result: OperationResult<OpenedWorkspace> }
  [APP_INVOKE.openLink]: { args: [link: AppLink]; result: OperationResult }
  [APP_INVOKE.getSystemInfo]: { args: []; result: OperationResult<SystemInfo> }
}

export interface AppEventMap {
  [APP_EVENT.openRequest]: { args: [at: number] }
}

export interface PlanetoSystemApi {
  loadBackups(workspaceId: string): Promise<OperationResult<BufferBackup[]>>
  saveBackups(workspaceId: string, backups: BufferBackup[]): Promise<OperationResult>
  openRequested(): Promise<OperationResult<OpenedWorkspace>>
  openLink(link: AppLink): Promise<OperationResult>
  getSystemInfo(): Promise<OperationResult<SystemInfo>>
  onOpenRequest(listener: () => void): Unsubscribe
}
