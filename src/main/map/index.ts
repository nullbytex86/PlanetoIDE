import { MAP_INVOKE, MAP_INVOKE_ALLOWLIST, type MapInvokeMap } from '@shared/map'
import { failure, success } from '../core/ipc-guard'
import type { ToolContext, ToolDomain } from '../core/tool-domain'
import { analyzeProjectMap } from './analyzer'

const isWorkspaceId = (args: readonly unknown[]): args is [string] =>
  args.length === 1 && typeof args[0] === 'string' && args[0].length > 0

export function createMapDomain(
  context: ToolContext<Record<never, never>>,
): ToolDomain<MapInvokeMap> {
  return {
    allowlist: MAP_INVOKE_ALLOWLIST,
    onWorkspaceClosed: () => undefined,
    validators: {
      [MAP_INVOKE.scan]: isWorkspaceId,
    },
    handlers: {
      [MAP_INVOKE.scan]: async (workspaceId) => {
        const ws = context.getWorkspace(workspaceId)
        if (!ws) {
          return failure('STALE_WORKSPACE', 'The opened folder changed before the map scan ran.')
        }
        try {
          const snapshot = await analyzeProjectMap(ws.root, ws.id)
          return success(snapshot)
        } catch {
          return failure('IO_ERROR', 'The project could not be analyzed.')
        }
      },
    },
  }
}
