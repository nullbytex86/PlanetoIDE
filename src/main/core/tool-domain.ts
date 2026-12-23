/**
 * The mechanism shared by the developer tool domains (terminal, search, git, language): guarded
 * requests, typed events and workspace lifecycle. Pure module (no electron).
 */
import type { OperationResult, WorkspaceChange, WorkspacePath } from '@shared/types'
import type { MessageBoxOptions } from 'electron'
import type { GuardContext } from '../workspace/path-guard'
import { failure } from './ipc-guard'
import type { SerialQueue } from './serial-queue'

export interface ToolWorkspace {
  readonly id: string
  /** Real path of the root. Never send it to the renderer. */
  readonly root: string
  readonly guard: GuardContext
  /** The same queue the file mutations go through. */
  readonly mutate: SerialQueue
}

export type EventPayload<E, C extends keyof E> = E[C] extends { args: [infer P] } ? P : never

export interface ToolContext<E> {
  /** `null` unless `workspaceId` names the open folder and its renderer is alive. */
  readonly getWorkspace: (workspaceId: string) => ToolWorkspace | null
  readonly emit: <C extends keyof E>(channel: C, payload: EventPayload<E, C>) => void
  /** Native question; shares the "one dialog at a time" lock. `null`: another one is open. */
  readonly confirm: (options: MessageBoxOptions) => Promise<number | null>
  /**
   * Recycle Bin, behind the path guard, without asking. Does not queue: a caller that needs
   * `workspace.mutate` calls it from inside its own task.
   */
  readonly trash: (workspace: ToolWorkspace, path: WorkspacePath) => Promise<OperationResult>
}

export type ToolArgs<M, C extends keyof M> = M[C] extends { args: infer A extends unknown[] }
  ? A
  : never

export type ToolResult<M, C extends keyof M> = M[C] extends { result: infer R } ? R : never

export type ToolValidator<M, C extends keyof M> = (
  args: readonly unknown[],
) => args is ToolArgs<M, C>

export type ToolHandler<M, C extends keyof M> = (
  ...args: ToolArgs<M, C>
) => ToolResult<M, C> | Promise<ToolResult<M, C>>

export type ToolValidators<M> = { readonly [C in keyof M]: ToolValidator<M, C> }

export type ToolHandlers<M> = { readonly [C in keyof M]: ToolHandler<M, C> }

export interface DomainLifecycle {
  onWorkspaceOpened?(workspace: ToolWorkspace): void
  /**
   * Another folder or none, renderer reload or crash, closed window. Synchronous. After a reload
   * the same workspace (same `id`) is opened again.
   */
  onWorkspaceClosed(workspaceId: string): void
  onFilesChanged?(change: WorkspaceChange): void
}

export interface ToolDomain<M> extends DomainLifecycle {
  readonly allowlist: readonly (keyof M)[]
  readonly validators: ToolValidators<M>
  readonly handlers: ToolHandlers<M>
}

/** A validator that accepts nothing, for a channel that is not implemented. */
export function rejectAll(args: readonly unknown[]): args is never {
  return args.length < 0
}

/** Like `guardedInvoke`: sender, arguments, handler, `INTERNAL`. Never rejects. */
export async function guardedToolInvoke<M, C extends keyof M>(
  domain: Pick<ToolDomain<M>, 'validators' | 'handlers'>,
  channel: C,
  trusted: boolean,
  args: readonly unknown[],
  onError: (error: unknown) => void = () => undefined,
): Promise<ToolResult<M, C> | Extract<OperationResult, { ok: false }>> {
  if (!trusted) return failure('UNAUTHORIZED_SENDER', 'The request was rejected.')
  try {
    const isValid: ToolValidator<M, C> = domain.validators[channel]
    if (!isValid(args)) return failure('INVALID_ARGUMENT', 'The request has invalid arguments.')
    const handler: ToolHandler<M, C> = domain.handlers[channel]
    return await handler(...args)
  } catch (error) {
    onError(error)
    return failure('INTERNAL', 'The operation failed.')
  }
}

export interface ToolContextPorts {
  readonly getWorkspace: (workspaceId: string) => ToolWorkspace | null
  readonly send: (channel: string, payload: unknown) => void
  readonly confirm: (options: MessageBoxOptions) => Promise<number | null>
  readonly trash: (workspace: ToolWorkspace, path: WorkspacePath) => Promise<OperationResult>
}

export function createToolContext<E>(ports: ToolContextPorts): ToolContext<E> {
  const { getWorkspace, send, confirm, trash } = ports
  return {
    getWorkspace,
    emit: (channel, payload) => send(String(channel), payload),
    confirm,
    trash,
  }
}

/** Creates the domains and passes the lifecycle events on. A failing one does not stop the rest. */
export function createDomainHost(onError: (error: unknown) => void) {
  const domains: DomainLifecycle[] = []
  let openId: string | null = null

  const each = (action: (domain: DomainLifecycle) => void): void => {
    for (const domain of domains) {
      try {
        action(domain)
      } catch (error) {
        onError(error)
      }
    }
  }

  return {
    install: <M>(create: () => ToolDomain<M>, register: (domain: ToolDomain<M>) => void): void => {
      try {
        const domain = create()
        register(domain)
        domains.push(domain)
      } catch (error) {
        onError(error)
      }
    },
    opened: (workspace: ToolWorkspace): void => {
      openId = workspace.id
      each((domain) => domain.onWorkspaceOpened?.(workspace))
    },
    closed: (workspaceId: string): void => {
      if (openId === workspaceId) openId = null
      each((domain) => domain.onWorkspaceClosed(workspaceId))
    },
    /** Only for the folder the domains currently have open. */
    filesChanged: (change: WorkspaceChange): void => {
      if (change.workspaceId !== openId) return
      each((domain) => domain.onFilesChanged?.(change))
    },
  }
}
