import {
  ACCOUNT_EVENT,
  ACCOUNT_INVOKE,
  type AccountState,
  type PlanetoAccountApi,
} from '@shared/account'
import { invoke, subscribe } from './bridge'

const isAccountState = (value: unknown): value is AccountState =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as Record<string, unknown>)['owner'] === 'boolean' &&
  'account' in value &&
  'job' in value

export const accountApi: PlanetoAccountApi = {
  getState: () => invoke(ACCOUNT_INVOKE.getState),
  signIn: () => invoke(ACCOUNT_INVOKE.signIn),
  cancelSignIn: () => invoke(ACCOUNT_INVOKE.cancelSignIn),
  signOut: () => invoke(ACCOUNT_INVOKE.signOut),
  rebuildAndUpdate: () => invoke(ACCOUNT_INVOKE.rebuildAndUpdate),
  publish: (bump) => invoke(ACCOUNT_INVOKE.publish, bump),
  openReleaseProgress: () => invoke(ACCOUNT_INVOKE.openReleaseProgress),
  onStateChange: (listener) => subscribe(ACCOUNT_EVENT.state, isAccountState, listener),
}
