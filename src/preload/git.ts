/** `window.planeto.git`. Owner: git-engineer. */
import { GIT_EVENT, GIT_INVOKE, type GitChangedEvent, type PlanetoGitApi } from '@shared/git'
import { invoke, subscribe } from './bridge'

function isChangedEvent(value: unknown): value is GitChangedEvent {
  return (
    typeof value === 'object' &&
    value !== null &&
    'workspaceId' in value &&
    typeof value.workspaceId === 'string'
  )
}

export const gitApi: PlanetoGitApi | undefined = {
  getState: (workspaceId) => invoke(GIT_INVOKE.getState, workspaceId),
  trust: (workspaceId) => invoke(GIT_INVOKE.trust, workspaceId),
  getDiff: (workspaceId, path, isStaged) => invoke(GIT_INVOKE.getDiff, workspaceId, path, isStaged),
  stage: (workspaceId, paths) => invoke(GIT_INVOKE.stage, workspaceId, paths),
  unstage: (workspaceId, paths) => invoke(GIT_INVOKE.unstage, workspaceId, paths),
  discard: (workspaceId, paths) => invoke(GIT_INVOKE.discard, workspaceId, paths),
  commit: (workspaceId, message) => invoke(GIT_INVOKE.commit, workspaceId, message),
  listBranches: (workspaceId) => invoke(GIT_INVOKE.listBranches, workspaceId),
  createBranch: (workspaceId, name) => invoke(GIT_INVOKE.createBranch, workspaceId, name),
  switchBranch: (workspaceId, name) => invoke(GIT_INVOKE.switchBranch, workspaceId, name),
  getLog: (workspaceId, limit) => invoke(GIT_INVOKE.getLog, workspaceId, limit),
  onChanged: (listener) => subscribe(GIT_EVENT.changed, isChangedEvent, listener),
}
