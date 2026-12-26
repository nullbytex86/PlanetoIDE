/**
 * Xcode projects on macOS: building the app of the open folder and showing the screen of the
 * simulator inside the IDE. The API exists only on a Mac.
 */
import type { OperationResult, Unsubscribe, WorkspacePath } from './types'

export interface XcodeSimulator {
  readonly udid: string
  /** For example `iPhone 16 Pro`. */
  readonly name: string
  /** For example `iOS 18.2`. */
  readonly runtime: string
}

export interface XcodeProject {
  /** The `.xcworkspace` or `.xcodeproj` of the open folder; `null` when it has none. */
  readonly container: WorkspacePath | null
  /**
   * Version of Xcode; `null` when it is not installed (the command line tools are not enough).
   * Looked for only when there is a container.
   */
  readonly xcode: string | null
  /** iPhones first, newest system first. */
  readonly simulators: readonly XcodeSimulator[]
}

export type XcodePhase = 'idle' | 'preparing' | 'building' | 'starting' | 'running' | 'failed'

export interface XcodeProblem {
  /** `null` for a file outside the folder or a problem without one. */
  readonly path: WorkspacePath | null
  readonly line: number
  readonly column: number
  readonly severity: 'error' | 'warning'
  readonly message: string
}

export interface XcodeState {
  readonly workspaceId: string
  readonly phase: XcodePhase
  readonly simulator: string | null
  /** Known after the first build, because reading them runs code of the project. */
  readonly schemes: readonly string[]
  readonly scheme: string | null
  readonly problems: readonly XcodeProblem[]
  readonly error: string | null
}

export const XCODE_APPEARANCES = ['light', 'dark'] as const
export type XcodeAppearance = (typeof XCODE_APPEARANCES)[number]

export const XCODE_INVOKE = {
  inspect: 'xcode:inspect',
  run: 'xcode:run',
  stop: 'xcode:stop',
  screen: 'xcode:screen',
  setAppearance: 'xcode:set-appearance',
  openSimulator: 'xcode:open-simulator',
  openInXcode: 'xcode:open-in-xcode',
} as const

export const XCODE_EVENT = { state: 'xcode:state' } as const

export const XCODE_INVOKE_ALLOWLIST = Object.values(XCODE_INVOKE)

export interface XcodeInvokeMap {
  [XCODE_INVOKE.inspect]: { args: [workspaceId: string]; result: OperationResult<XcodeProject> }
  [XCODE_INVOKE.run]: {
    args: [workspaceId: string, simulator: string, scheme: string | null]
    result: OperationResult
  }
  [XCODE_INVOKE.stop]: { args: [workspaceId: string]; result: OperationResult }
  [XCODE_INVOKE.screen]: { args: [workspaceId: string]; result: OperationResult<string> }
  [XCODE_INVOKE.setAppearance]: {
    args: [workspaceId: string, appearance: XcodeAppearance]
    result: OperationResult
  }
  [XCODE_INVOKE.openSimulator]: { args: [workspaceId: string]; result: OperationResult }
  [XCODE_INVOKE.openInXcode]: { args: [workspaceId: string]; result: OperationResult }
}

export interface XcodeEventMap {
  [XCODE_EVENT.state]: { args: [state: XcodeState] }
}

export interface PlanetoXcodeApi {
  /** Runs nothing of the project. */
  inspect(workspaceId: string): Promise<OperationResult<XcodeProject>>
  /**
   * Builds the app, installs it in the simulator and starts it; resolves when it runs. Main asks
   * once per open folder. Without a scheme it is the one named like the project, or the first.
   * A run that is replaced by a newer one ends with `CANCELLED`.
   */
  run(workspaceId: string, simulator: string, scheme: string | null): Promise<OperationResult>
  /** Ends the build or the app; a simulator that was started for it is shut down. */
  stop(workspaceId: string): Promise<OperationResult>
  /** The screen of the running simulator now, as a `data:` URL of a JPEG. */
  screen(workspaceId: string): Promise<OperationResult<string>>
  setAppearance(workspaceId: string, appearance: XcodeAppearance): Promise<OperationResult>
  /** Shows the window of the simulator, where the app can be touched. */
  openSimulator(workspaceId: string): Promise<OperationResult>
  openInXcode(workspaceId: string): Promise<OperationResult>
  onStateChange(listener: (state: XcodeState) => void): Unsubscribe
}
