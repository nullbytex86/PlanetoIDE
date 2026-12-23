/**
 * Host side of the preview postMessage protocol. Everything received is untrusted: source and
 * origin are checked here; structure, ranges, instance id, size and rate in `bridgeSession`.
 */
import {
  PREVIEW_PROTOCOL,
  PREVIEW_PROTOCOL_VERSION,
  type HostToPreviewMessage,
} from '@shared/types'
import { useEffect, useRef, useState, type RefObject } from 'react'
import { usePreviewStore } from '../../state/previewStore'
import { createBridgeSession, type BridgeSession } from './bridgeSession'

/** Keeps `state` acknowledgements well below the inbound limit while a slider is dragged. */
const CONFIGURE_INTERVAL_MS = 50

interface BridgeOptions {
  readonly frameRef: RefObject<HTMLIFrameElement | null>
  readonly instanceId: string
  readonly running: boolean
  readonly reducedMotion: boolean
  readonly unavailableMessage: string
}

export function usePreviewBridge(options: BridgeOptions): void {
  const { frameRef, instanceId, running, reducedMotion, unavailableMessage } = options
  const tweaks = usePreviewStore((state) => state.tweaks)
  /** Instance that sent `ready`; `sequence` changes if the same document announces itself again. */
  const [ready, setReady] = useState<{ instanceId: string; sequence: number } | null>(null)
  const lastSentAt = useRef(0)
  const sessionRef = useRef<BridgeSession | null>(null)

  useEffect(() => {
    const session = createBridgeSession({
      instanceId,
      unavailableMessage,
      onReady: () =>
        setReady((previous) => ({ instanceId, sequence: (previous?.sequence ?? 0) + 1 })),
    })
    sessionRef.current = session

    const onMessage = (event: MessageEvent<unknown>): void => {
      const source = frameRef.current?.contentWindow
      // The sandboxed document has an opaque origin, serialized as "null".
      if (!source || event.source !== source || event.origin !== 'null') return
      session.receive(event.data)
    }

    window.addEventListener('message', onMessage)
    return () => {
      window.removeEventListener('message', onMessage)
      session.dispose()
    }
  }, [frameRef, instanceId, unavailableMessage])

  // A boolean, so that a repeated `ready` cannot keep restarting the watchdog.
  const isReady = ready?.instanceId === instanceId
  // Paused and hidden previews are expected to be silent.
  useEffect(() => {
    const session = sessionRef.current
    session?.watch(running && isReady)
    return () => session?.watch(false)
  }, [instanceId, unavailableMessage, running, isReady])

  // Sends the full configuration after `ready` and after every change (trailing throttle).
  useEffect(() => {
    if (ready?.instanceId !== instanceId) return
    const message: HostToPreviewMessage = {
      protocol: PREVIEW_PROTOCOL,
      version: PREVIEW_PROTOCOL_VERSION,
      instanceId,
      type: 'configure',
      running,
      reducedMotion,
      tweaks,
    }
    const wait = Math.max(0, lastSentAt.current + CONFIGURE_INTERVAL_MS - performance.now())
    const timer = window.setTimeout(() => {
      lastSentAt.current = performance.now()
      // '*' is required for an opaque origin; the message holds no secrets or user data.
      frameRef.current?.contentWindow?.postMessage(message, '*')
    }, wait)
    return () => window.clearTimeout(timer)
  }, [frameRef, instanceId, ready, running, reducedMotion, tweaks])
}
