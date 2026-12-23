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
  typeof (value as Record<string, unknown>)['phase'] === 'string'

export const updatesApi: PlanetoUpdatesApi = {
  getState: () => invoke(UPDATES_INVOKE.getState),
  check: () => invoke(UPDATES_INVOKE.check),
  download: () => invoke(UPDATES_INVOKE.download),
  installNow: () => invoke(UPDATES_INVOKE.installNow),
  installOnQuit: () => invoke(UPDATES_INVOKE.installOnQuit),
  remindLater: () => invoke(UPDATES_INVOKE.remindLater),
  setPreferences: (patch) => invoke(UPDATES_INVOKE.setPreferences, patch),
  dismissWhatsNew: () => invoke(UPDATES_INVOKE.dismissWhatsNew),
  openReleasePage: () => invoke(UPDATES_INVOKE.openReleasePage),
  openLogs: () => invoke(UPDATES_INVOKE.openLogs),
  rebuildLocal: () => invoke(UPDATES_INVOKE.rebuildLocal),
  relaunch: () => invoke(UPDATES_INVOKE.relaunch),
  getReleaseHistory: () => invoke(UPDATES_INVOKE.getReleaseHistory),
  onStateChange: (listener) => subscribe(UPDATES_EVENT.state, isUpdateState, listener),
}
