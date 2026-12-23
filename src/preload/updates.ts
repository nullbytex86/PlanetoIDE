import {
  UPDATES_EVENT,
  UPDATES_INVOKE,
  type PlanetoUpdatesApi,
  type UpdateState,
} from '@shared/updates'
import { invoke, subscribe } from './bridge'

const isUpdateState = (value: unknown): value is UpdateState =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as Record<string, unknown>)['currentVersion'] === 'string' &&
  Array.isArray((value as Record<string, unknown>)['notifications'])

export const updatesApi: PlanetoUpdatesApi = {
  getState: () => invoke(UPDATES_INVOKE.getState),
  check: () => invoke(UPDATES_INVOKE.check),
  rebuildLocal: () => invoke(UPDATES_INVOKE.rebuildLocal),
  relaunch: () => invoke(UPDATES_INVOKE.relaunch),
  setRepo: (repo) => invoke(UPDATES_INVOKE.setRepo, repo),
  markAllRead: () => invoke(UPDATES_INVOKE.markAllRead),
  openRelease: (url) => invoke(UPDATES_INVOKE.openRelease, url),
  onStateChange: (listener) => subscribe(UPDATES_EVENT.state, isUpdateState, listener),
}
