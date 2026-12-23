import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createBridgeSession,
  MAX_MESSAGES_PER_SECOND,
  READY_TIMEOUT_MS,
  SILENCE_TIMEOUT_MS,
  type BridgeSession,
} from '../../../src/renderer/features/preview/bridgeSession'
import { usePreviewStore } from '../../../src/renderer/state/previewStore'
import { PREVIEW_PROTOCOL, PREVIEW_PROTOCOL_VERSION } from '../../../src/shared/types'

const store = () => usePreviewStore.getState()
let time = 0
let session: BridgeSession
let onReady: () => void

function send(type: string, fields: Record<string, unknown> = {}): void {
  session.receive({
    protocol: PREVIEW_PROTOCOL,
    version: PREVIEW_PROTOCOL_VERSION,
    instanceId: store().instanceId,
    type,
    ...fields,
  })
}

function wait(milliseconds: number): void {
  time += milliseconds
  vi.advanceTimersByTime(milliseconds)
}

/** `ready`, then the host configures a visible, unpaused preview. */
function start(): void {
  send('ready')
  session.watch(true)
}

beforeEach(() => {
  vi.useFakeTimers()
  time = 10_000
  store().reload()
  store().setPaused(false)
  onReady = vi.fn()
  session = createBridgeSession({
    instanceId: store().instanceId,
    unavailableMessage: 'unavailable',
    onReady,
    now: () => time,
  })
})

afterEach(() => {
  session.dispose()
  vi.useRealTimers()
})

describe('preview watchdog', () => {
  it('reports a running preview that goes silent, and recovers when it reports again', () => {
    start()
    send('state', { status: 'running' })
    wait(SILENCE_TIMEOUT_MS - 1)
    expect(store().unresponsive).toBe(false)
    wait(1)
    expect(store()).toMatchObject({ unresponsive: true, fps: null, status: 'running' })

    send('fps', { fps: 60 })
    expect(store()).toMatchObject({ unresponsive: false, fps: 60 })
    wait(SILENCE_TIMEOUT_MS)
    expect(store().unresponsive).toBe(true)
  })

  it('stays quiet while fps samples keep arriving', () => {
    start()
    send('state', { status: 'running' })
    for (let second = 0; second < 20; second += 1) {
      wait(1000)
      send('fps', { fps: 60 })
    }
    expect(store().unresponsive).toBe(false)
  })

  it('reports a preview that sends ready but never state, even with fps samples', () => {
    start()
    for (let second = 0; second < SILENCE_TIMEOUT_MS / 1000; second += 1) {
      wait(1000)
      send('fps', { fps: 60 })
    }
    expect(store()).toMatchObject({ unresponsive: true, status: 'loading' })
  })

  it('is not restarted by a repeated ready', () => {
    start()
    for (let second = 0; second < SILENCE_TIMEOUT_MS / 1000; second += 1) {
      wait(1000)
      send('ready')
      session.watch(true)
    }
    expect(store().unresponsive).toBe(true)
  })

  it('ignores paused and hidden previews and clears an earlier report', () => {
    start()
    send('state', { status: 'running' })
    wait(SILENCE_TIMEOUT_MS)
    session.watch(false)
    expect(store().unresponsive).toBe(false)
    wait(SILENCE_TIMEOUT_MS * 3)
    expect(store().unresponsive).toBe(false)
  })

  it('clears the report as soon as the user pauses', () => {
    start()
    wait(SILENCE_TIMEOUT_MS)
    store().setPaused(true)
    expect(store().unresponsive).toBe(false)
  })

  it('reports an error when ready never arrives', () => {
    wait(READY_TIMEOUT_MS)
    expect(store()).toMatchObject({ status: 'error', errorMessage: 'unavailable' })
  })

  it('does nothing after dispose', () => {
    start()
    session.dispose()
    wait(READY_TIMEOUT_MS * 2)
    expect(store()).toMatchObject({ status: 'loading', unresponsive: false })
  })
})

describe('preview message limits', () => {
  it('keeps only the first error of an instance', () => {
    send('error', { message: 'first' })
    send('error', { message: 'second' })
    expect(store().errorMessage).toBe('first')
    store().reload()
    store().reportError(store().instanceId, 'after reload')
    expect(store().errorMessage).toBe('after reload')
  })

  it('drops an oversized message and still truncates a merely long one', () => {
    send('error', { message: 'x'.repeat(100_000) })
    expect(store().status).toBe('loading')
    send('error', { message: 'y'.repeat(600) })
    expect(store().errorMessage).toBe('y'.repeat(500))
  })

  it('limits the message rate', () => {
    for (let index = 0; index < MAX_MESSAGES_PER_SECOND; index += 1) send('unknown')
    send('ready')
    expect(onReady).not.toHaveBeenCalled()
    wait(1000)
    send('ready')
    expect(onReady).toHaveBeenCalledTimes(1)
  })
})
