import { APP_EVENT, APP_INVOKE, type PlanetoSystemApi } from '@shared/app'
import { invoke, subscribe } from './bridge'

export const systemApi: PlanetoSystemApi = {
  loadBackups: (workspaceId) => invoke(APP_INVOKE.loadBackups, workspaceId),
  saveBackups: (workspaceId, backups) => invoke(APP_INVOKE.saveBackups, workspaceId, backups),
  openRequested: () => invoke(APP_INVOKE.openRequested),
  openLink: (link) => invoke(APP_INVOKE.openLink, link),
  getSystemInfo: () => invoke(APP_INVOKE.getSystemInfo),
  onOpenRequest: (listener) =>
    subscribe(
      APP_EVENT.openRequest,
      (value): value is number => typeof value === 'number',
      () => listener(),
    ),
}
