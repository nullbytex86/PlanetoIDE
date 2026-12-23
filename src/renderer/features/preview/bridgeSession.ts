/**
 * What the host does with the messages of one preview instance: rate and size limits, validation,
 * store updates and the watchdogs. No DOM, so it can be unit tested; `usePreviewBridge` checks
 * the source and origin of a message before it gets here.
 */
import { parsePreviewToHostMessage } from '@shared/preview-protocol'
import { usePreviewStore } from '../../state/previewStore'

export const READY_TIMEOUT_MS = 8000
/** A running preview reports about once per second; after this silence the sample is stale. */
export const FPS_STALE_MS = 3000
/** A preview that should be running and stays silent this long is not responding. */
export const SILENCE_TIMEOUT_MS = 5000
export const MAX_MESSAGES_PER_SECOND = 60
const MIN_REPEAT_MS = 500
/** Far above the longest text the protocol keeps. */
const MAX_TEXT_LENGTH = 4096

export interface BridgeSessionOptions {
  readonly instanceId: string
  readonly unavailableMessage: string
  /** Called for every accepted `ready`: the preview waits for its configuration. */
  readonly onReady: () => void
  readonly now?: () => number
}

export interface BridgeSession {
  /** `data` of a message that came from the preview frame. Still untrusted. */
  receive(data: unknown): void
  /** `true` while a configured, visible and unpaused preview is expected to report. */
  watch(expectRunning: boolean): void
  dispose(): void
}

/** Cheap rejection before a huge text is copied. */
function isOversized(data: unknown): boolean {
  if (typeof data !== 'object' || data === null || !('message' in data)) return false
  return typeof data.message === 'string' && data.message.length > MAX_TEXT_LENGTH
}

export function createBridgeSession(options: BridgeSessionOptions): BridgeSession {
  const { instanceId, unavailableMessage, onReady, now = () => performance.now() } = options
  let windowStart = 0
  let count = 0
  let readyAt = -MIN_REPEAT_MS
  let fpsAt = -MIN_REPEAT_MS
  let watching = false
  let disposed = false
  let staleTimer: ReturnType<typeof setTimeout> | undefined
  let silenceTimer: ReturnType<typeof setTimeout> | undefined
  const readyTimer = setTimeout(() => {
    usePreviewStore.getState().reportError(instanceId, unavailableMessage)
  }, READY_TIMEOUT_MS)

  /** (Re)starts the countdown; only `state` and `fps` of a running preview do that. */
  function expectSignOfLife(): void {
    clearTimeout(silenceTimer)
    silenceTimer = setTimeout(
      () => usePreviewStore.getState().reportUnresponsive(instanceId, true),
      SILENCE_TIMEOUT_MS,
    )
  }

  return {
    receive(data) {
      if (disposed) return
      const time = now()
      if (time - windowStart >= 1000) {
        windowStart = time
        count = 0
      }
      count += 1
      if (count > MAX_MESSAGES_PER_SECOND || isOversized(data)) return

      const message = parsePreviewToHostMessage(data, instanceId)
      if (message === null) return
      const store = usePreviewStore.getState()

      switch (message.type) {
        case 'ready':
          if (time - readyAt < MIN_REPEAT_MS) return
          readyAt = time
          clearTimeout(readyTimer)
          onReady()
          break
        case 'state':
          store.reportState(instanceId, message.status)
          if (watching && message.status === 'running') expectSignOfLife()
          break
        case 'fps':
          if (time - fpsAt < MIN_REPEAT_MS) return
          fpsAt = time
          store.reportFps(instanceId, message.fps)
          clearTimeout(staleTimer)
          staleTimer = setTimeout(
            () => usePreviewStore.getState().reportFps(instanceId, null),
            FPS_STALE_MS,
          )
          // A preview that never sent `state` is still loading, however many samples it sends.
          if (watching && usePreviewStore.getState().status === 'running') expectSignOfLife()
          break
        case 'error':
          store.reportError(instanceId, message.message)
          break
      }
    },

    watch(expectRunning) {
      if (disposed || expectRunning === watching) return
      watching = expectRunning
      if (watching) {
        expectSignOfLife()
      } else {
        clearTimeout(silenceTimer)
        usePreviewStore.getState().reportUnresponsive(instanceId, false)
      }
    },

    dispose() {
      disposed = true
      clearTimeout(readyTimer)
      clearTimeout(staleTimer)
      clearTimeout(silenceTimer)
    },
  }
}
