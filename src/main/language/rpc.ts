/** JSON-RPC with `Content-Length` frames, as much of it as the language server needs. */
import type { Readable, Writable } from 'node:stream'

export const MAX_MESSAGE_BYTES = 32 * 1024 * 1024
const MAX_HEADER_BYTES = 8 * 1024

export type RpcFailure = 'timeout' | 'closed' | 'response'

export class RpcError extends Error {
  constructor(readonly kind: RpcFailure) {
    super(`Language server request failed: ${kind}`)
    this.name = 'RpcError'
  }
}

export interface RpcOptions {
  readonly input: Readable
  readonly output: Writable
  readonly onNotification: (method: string, params: unknown) => void
  /** The stream is unusable (bad or oversized frame); the server has to be stopped. */
  readonly onFatal: () => void
  readonly maxMessageBytes?: number
}

export interface RpcConnection {
  request(method: string, params: unknown, timeoutMs: number): Promise<unknown>
  notify(method: string, params: unknown): void
  /** Rejects what is pending and ignores everything that still arrives. */
  dispose(): void
}

interface Pending {
  readonly resolve: (result: unknown) => void
  readonly reject: (error: RpcError) => void
  readonly timer: NodeJS.Timeout
}

export function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function createRpcConnection(options: RpcOptions): RpcConnection {
  const { input, output, onNotification, onFatal } = options
  const limit = options.maxMessageBytes ?? MAX_MESSAGE_BYTES
  const pending = new Map<number, Pending>()
  let nextId = 1
  let chunks: Buffer[] = []
  let buffered = 0
  /** Length of the body being received; `null` while reading a header. */
  let expected: number | null = null
  let isDisposed = false

  const send = (message: object): void => {
    if (isDisposed || !output.writable) return
    const body = Buffer.from(JSON.stringify({ jsonrpc: '2.0', ...message }), 'utf8')
    output.write(`Content-Length: ${body.length}\r\n\r\n`)
    output.write(body)
  }

  const dispose = (): void => {
    if (isDisposed) return
    isDisposed = true
    chunks = []
    buffered = 0
    for (const request of pending.values()) {
      clearTimeout(request.timer)
      request.reject(new RpcError('closed'))
    }
    pending.clear()
  }

  const fatal = (): void => {
    dispose()
    onFatal()
  }

  /** Requests of the server. It may not change files or run anything. */
  const answer = (id: number | string, method: string): void => {
    if (method === 'workspace/applyEdit') {
      send({ id, result: { applied: false } })
      return
    }
    send({ id, error: { code: -32601, message: 'Method not found' } })
  }

  const receive = (body: Buffer): void => {
    let message: unknown
    try {
      message = JSON.parse(body.toString('utf8'))
    } catch {
      fatal()
      return
    }
    if (!isRecord(message)) return
    const { id, method } = message
    if (typeof method === 'string') {
      if (typeof id === 'number' || typeof id === 'string') answer(id, method)
      else onNotification(method, message.params)
      return
    }
    if (typeof id !== 'number') return
    const request = pending.get(id)
    if (!request) return
    pending.delete(id)
    clearTimeout(request.timer)
    if (message.error !== undefined) request.reject(new RpcError('response'))
    else request.resolve(message.result)
  }

  /** Takes every complete frame out of the buffer. */
  const drain = (): void => {
    while (!isDisposed) {
      // Joining only when a frame can be complete keeps large messages linear.
      if (expected !== null && buffered < expected) return
      const data = chunks.length === 1 && chunks[0] ? chunks[0] : Buffer.concat(chunks)
      chunks = [data]
      if (expected === null) {
        const end = data.indexOf('\r\n\r\n')
        if (end < 0) {
          if (data.length > MAX_HEADER_BYTES) fatal()
          return
        }
        const header = data.toString('ascii', 0, end)
        const length = Number(/^content-length:\s*(\d+)\s*$/im.exec(header)?.[1] ?? Number.NaN)
        if (!Number.isSafeInteger(length) || length > limit) {
          fatal()
          return
        }
        expected = length
        chunks = [data.subarray(end + 4)]
        buffered = data.length - end - 4
      } else {
        const body = data.subarray(0, expected)
        chunks = [data.subarray(expected)]
        buffered = data.length - expected
        expected = null
        receive(body)
      }
    }
  }

  input.on('data', (chunk: Buffer) => {
    if (isDisposed) return
    chunks.push(chunk)
    buffered += chunk.length
    drain()
  })
  // A write to a server that has just died must not crash the main process.
  input.on('error', () => undefined)
  output.on('error', () => undefined)

  return {
    request(method, params, timeoutMs) {
      if (isDisposed) return Promise.reject(new RpcError('closed'))
      const id = nextId
      nextId += 1
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          pending.delete(id)
          send({ method: '$/cancelRequest', params: { id } })
          reject(new RpcError('timeout'))
        }, timeoutMs)
        pending.set(id, { resolve, reject, timer })
        send({ id, method, params })
      })
    },
    notify(method, params) {
      send({ method, params })
    },
    dispose,
  }
}
