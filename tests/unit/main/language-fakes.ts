/** A scripted language server on in-memory streams, and the context of one open folder. */
import { PassThrough } from 'node:stream'
import type { LanguageEventMap } from '@shared/language'
import type { MessageBoxOptions } from 'electron'
import type { ToolContext, ToolWorkspace } from '../../../src/main/core/tool-domain'
import { createSerialQueue } from '../../../src/main/core/serial-queue'
import type { ServerBundle, ServerProcess } from '../../../src/main/language/server-process'

export interface Message {
  readonly id?: number | string
  readonly method?: string
  readonly params?: unknown
  readonly result?: unknown
  readonly error?: unknown
}

export const BUNDLE: ServerBundle = {
  cli: 'C:\\ide\\cli.mjs',
  tsserver: 'C:\\ide\\node_modules\\typescript\\lib\\tsserver.js',
  typescriptVersion: '6.0.3',
}

export function frame(message: object): Buffer {
  const body = Buffer.from(JSON.stringify(message), 'utf8')
  return Buffer.concat([Buffer.from(`Content-Length: ${body.length}\r\n\r\n`), body])
}

export interface FakeServer extends ServerProcess {
  readonly input: PassThrough
  readonly output: PassThrough
  readonly received: Message[]
  isKilled: boolean
  send(message: object): void
  crash(): void
}

export interface FakeServerOptions {
  /** `null`: the server never says which TypeScript it uses. */
  readonly tsserver?: string | null
  /** Answer of a request; `undefined` leaves it unanswered. */
  readonly answer?: (method: string, params: unknown) => unknown
}

export function fakeServer(options: FakeServerOptions = {}): FakeServer {
  const input = new PassThrough()
  const output = new PassThrough()
  const received: Message[] = []
  const tsserver = options.tsserver === undefined ? BUNDLE.tsserver : options.tsserver
  let exit: (() => void) | null = null
  let buffer = Buffer.alloc(0)

  const server: FakeServer = {
    input,
    output,
    received,
    isKilled: false,
    onExit: (listener) => {
      exit = listener
    },
    kill: () => {
      server.isKilled = true
    },
    send: (message) => {
      input.write(frame({ jsonrpc: '2.0', ...message }))
    },
    crash: () => exit?.(),
  }

  output.on('data', (chunk: Buffer) => {
    buffer = Buffer.concat([buffer, chunk])
    for (;;) {
      const end = buffer.indexOf('\r\n\r\n')
      if (end < 0) return
      const length = Number(/\d+/.exec(buffer.toString('ascii', 0, end))?.[0])
      if (buffer.length < end + 4 + length) return
      const message = JSON.parse(buffer.toString('utf8', end + 4, end + 4 + length)) as Message
      buffer = buffer.subarray(end + 4 + length)
      received.push(message)
      if (message.method === undefined || message.id === undefined) continue
      if (message.method === 'initialize') {
        if (tsserver !== null) {
          server.send({
            method: 'window/logMessage',
            params: {
              type: 3,
              message: `Using Typescript version (user-setting) 6.0.3 from path "${tsserver}"`,
            },
          })
        }
        server.send({ id: message.id, result: { capabilities: {} } })
        continue
      }
      const result = options.answer?.(message.method, message.params)
      if (result !== undefined) server.send({ id: message.id, result })
    }
  })
  return server
}

export interface Emitted {
  readonly channel: keyof LanguageEventMap
  readonly payload: Readonly<Record<string, unknown>>
}

export function fakeContext(root: string) {
  const workspace: ToolWorkspace = {
    id: 'ws-1',
    root,
    guard: { root, protectedDirectory: `${root}\\user-data` },
    mutate: createSerialQueue(),
  }
  const emitted: Emitted[] = []
  /** `answer`: the button of the trust question; `questions`: every question asked. */
  const state = {
    isOpen: true,
    answer: (): Promise<number | null> => Promise.resolve(0),
    questions: [] as MessageBoxOptions[],
  }
  const context: ToolContext<LanguageEventMap> = {
    getWorkspace: (id) => (state.isOpen && id === workspace.id ? workspace : null),
    emit: (channel, payload) => {
      emitted.push({ channel, payload: structuredClone(payload) as Record<string, unknown> })
    },
    confirm: (question) => {
      state.questions.push(question)
      return state.answer()
    },
    trash: () => Promise.reject(new Error('not used')),
  }
  return { context, workspace, emitted, state }
}
