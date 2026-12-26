import { XCODE_EVENT, XCODE_INVOKE, type PlanetoXcodeApi, type XcodeState } from '@shared/xcode'
import { invoke, subscribe } from './bridge'

const isXcodeState = (value: unknown): value is XcodeState =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as Record<string, unknown>)['workspaceId'] === 'string' &&
  typeof (value as Record<string, unknown>)['phase'] === 'string'

export const xcodeApi: PlanetoXcodeApi = {
  inspect: (workspaceId) => invoke(XCODE_INVOKE.inspect, workspaceId),
  run: (workspaceId, simulator, scheme) => invoke(XCODE_INVOKE.run, workspaceId, simulator, scheme),
  stop: (workspaceId) => invoke(XCODE_INVOKE.stop, workspaceId),
  screen: (workspaceId) => invoke(XCODE_INVOKE.screen, workspaceId),
  setAppearance: (workspaceId, appearance) =>
    invoke(XCODE_INVOKE.setAppearance, workspaceId, appearance),
  openSimulator: (workspaceId) => invoke(XCODE_INVOKE.openSimulator, workspaceId),
  openInXcode: (workspaceId) => invoke(XCODE_INVOKE.openInXcode, workspaceId),
  onStateChange: (listener) => subscribe(XCODE_EVENT.state, isXcodeState, listener),
}
