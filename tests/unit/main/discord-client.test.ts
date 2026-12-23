import { randomUUID } from 'node:crypto'
import { createServer, type Server, type Socket } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createDiscordClient,
  createFrameDecoder,
  encodeFrame,
  type DiscordActivity,
  type DiscordClient,
} from '../../../src/main/discord/client'

const activity = (details: string): DiscordActivity => ({
  type: 0,
  details,
  assets: { large_image: 'planeto', large_text: 'PlanetoIDE' },
})

interface Received {
  readonly op: number
  readonly payload: { cmd?: string; args?: { activity: DiscordActivity | null } }
}

/** Stands in for the Discord client on a private pipe. */
function fakeDiscord(path: string, accept = true) {
  const received: Received[] = []
  const sockets = new Set<Socket>()
  const server: Server = createServer((socket) => {
    sockets.add(socket)
    socket.on('close', () => sockets.delete(socket))
    socket.on('error', () => undefined)
    const decode = createFrameDecoder((op, payload) => {
      received.push({ op, payload: payload as Received['payload'] })
      if (op !== 0) return
      if (accept) socket.write(encodeFrame(1, { cmd: 'DISPATCH', evt: 'READY', data: {} }))
      else socket.end(encodeFrame(2, { code: 4000, message: 'Invalid Client ID' }))
    })
    socket.on('data', decode)
  })
  return {
    received,
    activities: () =>
      received
        .filter(({ payload }) => payload.cmd === 'SET_ACTIVITY')
        .map(({ payload }) => payload.args?.activity?.details ?? null),
    sendAll: (frame: Buffer) => sockets.forEach((socket) => socket.write(frame)),
    start: () => new Promise<void>((resolve) => server.listen(path, resolve)),
    stop: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve())
        sockets.forEach((socket) => socket.destroy())
      }),
  }
}

const newPath = (): string =>
  process.platform === 'win32'
    ? `\\\\.\\pipe\\planeto-test-${randomUUID()}`
    : join(tmpdir(), `planeto-${randomUUID()}`)

describe('Discord frames', () => {
  it('joins split chunks and splits joined ones', () => {
    const frames: unknown[] = []
    const decode = createFrameDecoder((op, payload) => frames.push([op, payload]))
    const bytes = Buffer.concat([encodeFrame(1, { name: 'żółw' }), encodeFrame(3, 7)])
    for (const byte of bytes) decode(Buffer.from([byte]))
    decode(bytes)
    const once = [
      [1, { name: 'żółw' }],
      [3, 7],
    ]
    expect(frames).toEqual([...once, ...once])
  })

  it('refuses an oversized frame', () => {
    const header = Buffer.alloc(8)
    header.writeInt32LE(2 ** 30, 4)
    expect(() => createFrameDecoder(() => undefined)(header)).toThrow()
  })
})

describe('Discord client', () => {
  const cleanup: (() => Promise<void>)[] = []
  afterEach(async () => {
    for (const stop of cleanup.splice(0).reverse()) await stop()
  })

  const createClient = (path: string, minUpdateMs = 0): DiscordClient => {
    const client = createDiscordClient({
      applicationId: '1',
      pipePath: (index) => (index === 0 ? path : `${path}-none`),
      reconnectMs: 30,
      minUpdateMs,
    })
    cleanup.push(() => client.dispose())
    return client
  }

  const startDiscord = async (path: string, accept = true) => {
    const discord = fakeDiscord(path, accept)
    await discord.start()
    cleanup.push(() => discord.stop())
    return discord
  }

  it('sends the activity once and skips an unchanged one', async () => {
    const path = newPath()
    const discord = await startDiscord(path)
    const client = createClient(path)
    client.setActivity(activity('one'))
    await vi.waitFor(() => expect(discord.activities()).toEqual(['one']))
    expect(client.getStatus()).toBe('connected')
    expect(discord.received[0]).toEqual({ op: 0, payload: { v: 1, client_id: '1' } })
    client.setActivity(activity('one'))
    client.setActivity(activity('two'))
    await vi.waitFor(() => expect(discord.activities()).toEqual(['one', 'two']))
  })

  it('sends only the latest of quick changes', async () => {
    const path = newPath()
    const discord = await startDiscord(path)
    const client = createClient(path, 150)
    client.setActivity(activity('one'))
    await vi.waitFor(() => expect(discord.activities()).toEqual(['one']))
    client.setActivity(activity('two'))
    client.setActivity(activity('three'))
    await vi.waitFor(() => expect(discord.activities()).toEqual(['one', 'three']))
  })

  it('connects when Discord starts later and again after its restart', async () => {
    const path = newPath()
    const client = createClient(path)
    client.setActivity(activity('one'))
    await vi.waitFor(() => expect(client.getStatus()).toBe('waiting'))

    const first = await startDiscord(path)
    await vi.waitFor(() => expect(first.activities()).toEqual(['one']))
    await first.stop()
    await vi.waitFor(() => expect(client.getStatus()).toBe('waiting'))

    const second = await startDiscord(path)
    await vi.waitFor(() => expect(second.activities()).toEqual(['one']))
    expect(client.getStatus()).toBe('connected')
  })

  it('clears the activity when it is turned off and when it is disposed', async () => {
    const path = newPath()
    const discord = await startDiscord(path)
    const client = createClient(path)
    client.setActivity(activity('one'))
    await vi.waitFor(() => expect(discord.activities()).toEqual(['one']))
    client.setActivity(null)
    expect(client.getStatus()).toBe('disabled')
    await vi.waitFor(() => expect(discord.activities()).toEqual(['one', null]))
    client.setActivity(activity('two'))
    await vi.waitFor(() => expect(discord.activities()).toEqual(['one', null, 'two']))
    await client.dispose()
    await vi.waitFor(() => expect(discord.activities()).toEqual(['one', null, 'two', null]))
  })

  it('reports an unknown application and answers pings', async () => {
    const refusing = newPath()
    await startDiscord(refusing, false)
    const rejected = createClient(refusing)
    rejected.setActivity(activity('one'))
    await vi.waitFor(() => expect(rejected.getStatus()).toBe('rejected'))

    const path = newPath()
    const discord = await startDiscord(path)
    createClient(path).setActivity(activity('one'))
    await vi.waitFor(() => expect(discord.activities()).toEqual(['one']))
    discord.sendAll(encodeFrame(3, { n: 5 }))
    await vi.waitFor(() => expect(discord.received.at(-1)).toEqual({ op: 4, payload: { n: 5 } }))
  })
})
