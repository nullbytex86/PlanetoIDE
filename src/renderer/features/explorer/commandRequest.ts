import { useExplorerCommandStore } from '../../state/explorerCommandStore'

type Request = ReturnType<typeof useExplorerCommandStore.getState>['request']

/** Kept outside the component: a remounted explorer must not run an old request again. */
let handledId = 0

/** The kind to create, once per request; `null` when there is nothing new. */
export function takeCreateRequest(request: Request): 'file' | 'directory' | null {
  if (request === null || request.id === handledId) return null
  handledId = request.id
  return request.kind
}
