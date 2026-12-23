/**
 * Discord Rich Presence over the local IPC pipe of the Discord client. No user token, no login:
 * the pipe only accepts a public application id. Reconnects on its own while there is something
 * to show. Pure Node (no electron).
 */
import { randomUUID } from 'node:crypto'
import { connect, type Socket } from 'node:net'
import type { DiscordStatus } from '@shared/discord'

const OP_HANDSHAKE = 0
const OP_FRAME = 1
const OP_CLOSE = 2
const OP_PING = 3
const OP_PONG = 4

const HEADER_BYTES = 8
const MAX_FRAME_BYTES = 1024 * 1024
const PIPE_COUNT = 10

export interface DiscordActivity {
  readonly type: 0
  readonly details?: string
  readonly state?: string
  readonly timestamps?: { readonly start: number }
  readonly assets: {
    readonly large_image: string
    readonly large_text: string
    readonly small_image?: string
    readonly small_text?: string
  }
  readonly buttons?: readonly { readonly label: string; readonly url: string }[]
}

export interface DiscordClientOptions {
  readonly applicationId: string
  readonly onStatus?: (status: DiscordStatus) => void
  readonly pipePath?: (index: number) => string
  readonly reconnectMs?: number
  /** Discord accepts 5 activity updates in 20 seconds. */
  readonly minUpdateMs?: number
  readonly connectTimeoutMs?: number
}

export interface DiscordClient {
  /** The latest activity wins; `null` clears it and disconnects. */
  setActivity(activity: DiscordActivity | null): void
  getStatus(): DiscordStatus
  /** Clears the activity and closes the pipe. Resolves within `timeoutMs`. */
  dispose(timeoutMs?: number): Promise<void>
}

export function encodeFrame(op: number, payload: unknown): Buffer {
  const body = Buffer.from(JSON.stringify(payload), 'utf8')
  const frame = Buffer.alloc(HEADER_BYTES + body.length)
  frame.writeInt32LE(op, 0)
  frame.writeInt32LE(body.length, 4)
  body.copy(frame, HEADER_BYTES)
  return frame
}

/** Splits a byte stream into frames. Throws on a malformed one. */
export function createFrameDecoder(onFrame: (op: number, payload: unknown) => void) {
  let pending: Buffer = Buffer.alloc(0)
  return (chunk: Buffer): void => {
    pending = Buffer.concat([pending, chunk])
    while (pending.length >= HEADER_BYTES) {
      const op = pending.readInt32LE(0)
      const length = pending.readInt32LE(4)
      if (length < 0 || length > MAX_FRAME_BYTES) throw new Error('Malformed Discord frame')
      if (pending.length < HEADER_BYTES + length) return
      const body = pending.subarray(HEADER_BYTES, HEADER_BYTES + length).toString('utf8')
      pending = pending.subarray(HEADER_BYTES + length)
      onFrame(op, body === '' ? null : JSON.parse(body))
    }
  }
}

const defaultPipePath = (index: number): string =>
  process.platform === 'win32'
    ? `\\\\?\\pipe\\discord-ipc-${index}`
    : `${process.env['XDG_RUNTIME_DIR'] ?? process.env['TMPDIR'] ?? '/tmp'}/discord-ipc-${index}`

function eventOf(payload: unknown): string | null {
  if (typeof payload !== 'object' || payload === null || !('evt' in payload)) return null
  return typeof payload.evt === 'string' ? payload.evt : null
}

export function createDiscordClient(options: DiscordClientOptions): DiscordClient {
  const {
    applicationId,
    onStatus,
    pipePath = defaultPipePath,
    reconnectMs = 10_000,
    minUpdateMs = 4_000,
    connectTimeoutMs = 5_000,
  } = options

  let wanted: DiscordActivity | null = null
  /** JSON of the activity Discord has now; `null` when it has none. */
  let sent: string | null = null
  let status: DiscordStatus = 'disabled'
  let socket: Socket | null = null
  let ready = false
  let connecting = false
  let disposed = false
  let lastSentAt = 0
  let reconnectTimer: NodeJS.Timeout | null = null
  let updateTimer: NodeJS.Timeout | null = null

  const setStatus = (next: DiscordStatus): void => {
    if (status === next) return
    status = next
    onStatus?.(next)
  }

  const activityFrame = (activity: DiscordActivity | null): Buffer =>
    encodeFrame(OP_FRAME, {
      cmd: 'SET_ACTIVITY',
      args: { pid: process.pid, activity },
      nonce: randomUUID(),
    })

  const stopTimers = (): void => {
    if (reconnectTimer) clearTimeout(reconnectTimer)
    if (updateTimer) clearTimeout(updateTimer)
    reconnectTimer = null
    updateTimer = null
  }

  const scheduleReconnect = (): void => {
    if (disposed || wanted === null || reconnectTimer) return
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null
      void open()
    }, reconnectMs)
  }

  const flush = (): void => {
    if (!ready || !socket || wanted === null) return
    const next = JSON.stringify(wanted)
    if (next === sent || updateTimer) return
    const wait = lastSentAt + minUpdateMs - Date.now()
    if (wait > 0) {
      updateTimer = setTimeout(() => {
        updateTimer = null
        flush()
      }, wait)
      return
    }
    lastSentAt = Date.now()
    sent = next
    socket.write(activityFrame(wanted))
  }

  const drop = (target: Socket): void => {
    target.destroy()
    if (socket !== target) return
    socket = null
    ready = false
    sent = null
    if (wanted === null || disposed) return
    if (status !== 'rejected') setStatus('waiting')
    scheduleReconnect()
  }

  /** Resolves with a socket that finished the handshake, or `null`. */
  const handshake = (path: string): Promise<Socket | null> =>
    new Promise((resolve) => {
      const candidate = connect(path)
      let settled = false
      const settle = (value: Socket | null): void => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        if (value === null) candidate.destroy()
        resolve(value)
      }
      const timer = setTimeout(() => settle(null), connectTimeoutMs)

      const decode = createFrameDecoder((op, payload) => {
        if (op === OP_PING) candidate.write(encodeFrame(OP_PONG, payload))
        else if (op === OP_CLOSE) {
          // Discord closes right after the handshake when it does not know the application.
          setStatus('rejected')
          settle(null)
          drop(candidate)
        } else if (op === OP_FRAME) {
          // READY carries the Discord account of the user: deliberately not read.
          const event = eventOf(payload)
          if (event === 'READY') settle(candidate)
          else if (event === 'ERROR') setStatus('rejected')
          else if (socket === candidate) setStatus('connected')
        }
      })

      candidate.on('connect', () =>
        candidate.write(encodeFrame(OP_HANDSHAKE, { v: 1, client_id: applicationId })),
      )
      candidate.on('data', (chunk: Buffer) => {
        try {
          decode(chunk)
        } catch {
          settle(null)
          drop(candidate)
        }
      })
      candidate.on('error', () => settle(null))
      candidate.on('close', () => {
        settle(null)
        drop(candidate)
      })
    })

  const open = async (): Promise<void> => {
    if (disposed || connecting || socket || wanted === null) return
    connecting = true
    let opened: Socket | null = null
    for (let index = 0; index < PIPE_COUNT && !opened; index++) {
      if (disposed || wanted === null) break
      opened = await handshake(pipePath(index))
    }
    connecting = false
    if (opened?.destroyed) opened = null
    if (disposed || wanted === null) {
      opened?.destroy()
      return
    }
    if (!opened) {
      if (status !== 'rejected') setStatus('waiting')
      scheduleReconnect()
      return
    }
    socket = opened
    ready = true
    sent = null
    lastSentAt = 0
    setStatus('connected')
    flush()
  }

  /** Clears what Discord shows and closes the pipe, which clears it as well. */
  const close = (timeoutMs: number): Promise<void> => {
    stopTimers()
    const target = socket
    socket = null
    ready = false
    sent = null
    if (!target || target.destroyed) return Promise.resolve()
    return new Promise((resolve) => {
      const timer = setTimeout(() => target.destroy(), timeoutMs)
      target.once('close', () => {
        clearTimeout(timer)
        resolve()
      })
      target.write(activityFrame(null))
      target.end()
    })
  }

  return {
    setActivity: (activity) => {
      if (disposed) return
      wanted = activity
      if (activity === null) {
        setStatus('disabled')
        void close(1_000)
        return
      }
      if (status === 'disabled') setStatus('waiting')
      if (socket) flush()
      else if (!reconnectTimer) void open()
    },
    getStatus: () => status,
    dispose: (timeoutMs = 500) => {
      disposed = true
      wanted = null
      return close(timeoutMs)
    },
  }
}
