import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createRpcConnection } from '../../../src/main/language/rpc'
import { createSanitizer } from '../../../src/main/language/sanitize'
import { resolveServerBundle } from '../../../src/main/language/server-process'
import { createLanguageService } from '../../../src/main/language/service'
import { translateCompletion, wordBefore } from '../../../src/main/language/translate'
import { UNTRUSTED_MESSAGE } from '../../../src/main/language/trust'
import { fromFileUri } from '../../../src/main/language/uri'
import { LANGUAGE_VALIDATORS } from '../../../src/main/language/validate'
import { builtInMode } from '../../../src/renderer/features/editor/liveLanguage/builtInGate'
import {
  BUNDLE,
  fakeContext,
  fakeServer,
  type FakeServer,
  type FakeServerOptions,
  frame,
} from './language-fakes'
import { removeTemporaryDirectories, temporaryDirectory } from './temp-directory'

const disposers: (() => void)[] = []

afterEach(async () => {
  for (const dispose of disposers.splice(0)) dispose()
  await removeTemporaryDirectories()
})

async function setup(options: FakeServerOptions = {}, requestTimeoutMs = 2000) {
  const root = await temporaryDirectory()
  await writeFile(join(root, 'a.ts'), 'const a = 1\n')
  const fake = fakeContext(root)
  const servers: FakeServer[] = []
  const service = createLanguageService(fake.context, {
    findBundle: () => BUNDLE,
    launch: () => {
      const server = fakeServer(options)
      servers.push(server)
      return server
    },
    restartDelayMs: 1,
    requestTimeoutMs,
  })
  disposers.push(() => service.onWorkspaceClosed('ws-1'))
  const { handlers } = service
  const open = (content = 'const a = 1\n', version = 1, path = 'a.ts') =>
    handlers['language:open-document']('ws-1', { path, version, content })
  const hover = (version = 1) =>
    handlers['language:hover']('ws-1', {
      path: 'a.ts',
      version,
      position: { line: 1, column: 7 },
    })
  const statuses = () =>
    fake.emitted
      .filter((event) => event.channel === 'language:state-change')
      .map((event) => event.payload.status)
  const ready = () => vi.waitFor(() => expect(statuses().at(-1)).toBe('ready'))
  return { ...fake, root, service, handlers, servers, open, hover, statuses, ready }
}

const latest = (servers: readonly FakeServer[]): FakeServer => {
  const server = servers.at(-1)
  if (!server) throw new Error('no server')
  return server
}

describe('JSON-RPC frames', () => {
  const connect = (maxMessageBytes?: number) => {
    const input = new PassThrough()
    const onNotification = vi.fn()
    const onFatal = vi.fn()
    const rpc = createRpcConnection({
      input,
      output: new PassThrough(),
      onNotification,
      onFatal,
      maxMessageBytes,
    })
    return { input, rpc, onNotification, onFatal }
  }

  it('reads split and glued frames, with multi-byte text', () => {
    const { input, onNotification } = connect()
    const bytes = Buffer.concat([
      frame({ method: 'first', params: 'zażółć 🙂' }),
      frame({ method: 'second', params: 2 }),
    ])
    for (let index = 0; index < bytes.length; index += 3) {
      input.write(bytes.subarray(index, index + 3))
    }
    input.write(Buffer.concat([frame({ method: 'third' }), frame({ method: 'fourth' })]))
    expect(onNotification.mock.calls.map(([method]) => method as string)).toEqual([
      'first',
      'second',
      'third',
      'fourth',
    ])
    expect(onNotification.mock.calls[0]?.[1]).toBe('zażółć 🙂')
  })

  it('stops on an oversized message', () => {
    const { input, onFatal, onNotification } = connect(16)
    input.write(frame({ method: 'a-long-notification' }))
    expect(onFatal).toHaveBeenCalledOnce()
    expect(onNotification).not.toHaveBeenCalled()
  })

  it('cancels a request that times out', async () => {
    const input = new PassThrough()
    const output = new PassThrough()
    let written = ''
    output.on('data', (chunk: Buffer) => (written += chunk.toString('utf8')))
    const rpc = createRpcConnection({
      input,
      output,
      onNotification: vi.fn(),
      onFatal: vi.fn(),
    })
    await expect(rpc.request('slow', {}, 5)).rejects.toMatchObject({ kind: 'timeout' })
    expect(written).toContain('$/cancelRequest')
  })
})

describe('language service with a fake server', () => {
  it('starts on the first document and reports ready', async () => {
    const t = await setup()
    expect(t.handlers['language:get-state']('ws-1')).toEqual({
      ok: true,
      value: { status: 'stopped', message: null },
    })
    await expect(t.open()).resolves.toMatchObject({ ok: true })
    await t.ready()
    expect(t.statuses()).toEqual(['starting', 'ready'])
    const methods = latest(t.servers).received.map((message) => message.method)
    expect(methods).toEqual(['initialize', 'initialized', 'textDocument/didOpen'])
  })

  it('hardens the initialization', async () => {
    const t = await setup()
    await t.open()
    await t.ready()
    expect(latest(t.servers).received[0]?.params).toMatchObject({
      initializationOptions: {
        plugins: [],
        disableAutomaticTypingAcquisition: true,
        tsserver: { path: BUNDLE.tsserver, useSyntaxServer: 'never' },
      },
    })
    expect(JSON.stringify(latest(t.servers).received[0])).not.toContain('allowLocalPluginLoads')
  })

  it('refuses server requests', async () => {
    const t = await setup()
    await t.open()
    await t.ready()
    const server = latest(t.servers)
    server.send({ id: 'a', method: 'workspace/applyEdit', params: { edit: {} } })
    server.send({ id: 'b', method: 'workspace/executeCommand', params: {} })
    await vi.waitFor(() => {
      expect(server.received).toContainEqual(
        expect.objectContaining({ id: 'a', result: { applied: false } }),
      )
      expect(server.received).toContainEqual(
        expect.objectContaining({ id: 'b', error: expect.objectContaining({ code: -32601 }) }),
      )
    })
  })

  it('fails when another TypeScript is reported, or none', async () => {
    for (const tsserver of ['C:\\project\\node_modules\\typescript\\lib\\tsserver.js', null]) {
      const t = await setup({ tsserver })
      await t.open()
      await vi.waitFor(() => expect(t.statuses().at(-1)).toBe('failed'))
      expect(latest(t.servers).isKilled).toBe(true)
      expect(t.servers).toHaveLength(1)
    }
  })

  it('restarts three times after crashes, then waits for the user', async () => {
    const t = await setup()
    await t.open()
    for (let count = 1; count <= 4; count += 1) {
      await vi.waitFor(() => {
        expect(t.servers).toHaveLength(count)
        expect(t.statuses().at(-1)).toBe('ready')
      })
      latest(t.servers).crash()
    }
    expect(t.statuses().at(-1)).toBe('failed')
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(t.servers).toHaveLength(4)
    await expect(t.hover()).resolves.toMatchObject({ error: { code: 'NOT_AVAILABLE' } })

    expect(t.handlers['language:restart']('ws-1')).toMatchObject({ ok: true })
    await t.ready()
    expect(t.servers).toHaveLength(5)
    expect(latest(t.servers).received.at(-1)?.method).toBe('textDocument/didOpen')
  })

  it('answers about versions, unknown documents and timeouts', async () => {
    const t = await setup({ answer: () => undefined }, 20)
    await t.open()
    await t.ready()
    await expect(t.hover(2)).resolves.toMatchObject({ error: { code: 'CANCELLED' } })
    await expect(t.hover()).resolves.toMatchObject({ error: { code: 'NOT_AVAILABLE' } })
    await expect(
      t.handlers['language:change-document']('ws-1', { path: 'a.ts', version: 1, content: '' }),
    ).resolves.toMatchObject({ error: { code: 'CANCELLED' } })
    await expect(t.handlers['language:close-document']('ws-1', 'b.ts')).resolves.toMatchObject({
      error: { code: 'NOT_FOUND' },
    })
  })

  it('cancels an answer that arrives after a newer version', async () => {
    const t = await setup()
    await t.open()
    await t.ready()
    const pending = t.hover()
    const server = latest(t.servers)
    await vi.waitFor(() => expect(server.received.at(-1)?.method).toBe('textDocument/hover'))
    const id = server.received.at(-1)?.id
    await t.handlers['language:change-document']('ws-1', {
      path: 'a.ts',
      version: 2,
      content: 'const b = 1\n',
    })
    server.send({ id, result: { contents: 'old' } })
    await expect(pending).resolves.toMatchObject({ error: { code: 'CANCELLED' } })
  })

  it('checks type, size and existence of a document', async () => {
    const t = await setup()
    await expect(t.open('x', 1, 'a.txt')).resolves.toMatchObject({
      error: { code: 'UNSUPPORTED_CONTENT' },
    })
    await expect(t.open('x', 1, 'missing.ts')).resolves.toMatchObject({
      error: { code: 'NOT_FOUND' },
    })
    await expect(t.open('x'.repeat(1024 * 1024 + 1))).resolves.toMatchObject({
      error: { code: 'TOO_LARGE' },
    })
    expect(t.servers).toHaveLength(0)
  })

  it('keeps URIs outside the folder away from the renderer', async () => {
    const t = await setup({
      answer: (method) =>
        method === 'textDocument/definition'
          ? [join(t.root, 'a.ts'), 'C:\\Windows\\lib.d.ts', join(t.root, '.git', 'x.ts')].map(
              (path) => ({
                uri: pathToFileURL(path).href,
                range: { start: { line: 0, character: 0 }, end: { line: 0, character: 1 } },
              }),
            )
          : null,
    })
    await t.open()
    await t.ready()
    const result = await t.handlers['language:get-definition']('ws-1', {
      path: 'a.ts',
      version: 1,
      position: { line: 1, column: 7 },
    })
    expect(result).toEqual({
      ok: true,
      value: {
        locations: [
          { path: 'a.ts', range: { start: { line: 1, column: 1 }, end: { line: 1, column: 2 } } },
        ],
        outsideWorkspace: 2,
      },
    })
  })

  it('forwards diagnostics of open documents only, without absolute paths', async () => {
    const t = await setup()
    await t.open()
    await t.ready()
    const range = { start: { line: 0, character: 6 }, end: { line: 0, character: 7 } }
    const publish = (path: string) =>
      latest(t.servers).send({
        method: 'textDocument/publishDiagnostics',
        params: {
          uri: pathToFileURL(path).href.replace(/^file:\/\/\/(\w):/, 'file:///$1%3A'),
          diagnostics: [{ range, severity: 2, message: `See '${join(t.root, 'b.ts')}'.` }],
        },
      })
    publish(join(t.root, 'other.ts'))
    publish(join(t.root, 'a.ts'))
    await vi.waitFor(() =>
      expect(t.emitted.filter((event) => event.channel === 'language:diagnostics')).toHaveLength(1),
    )
    expect(t.emitted.at(-1)?.payload).toMatchObject({
      workspaceId: 'ws-1',
      path: 'a.ts',
      diagnostics: [
        { severity: 'warning', message: "See './b.ts'.", range: { start: { column: 7 } } },
      ],
    })
  })

  it('stops the server and stays silent when the folder closes', async () => {
    const t = await setup()
    await t.open()
    await t.ready()
    const count = t.emitted.length
    t.state.isOpen = false
    t.service.onWorkspaceClosed('ws-1')
    latest(t.servers).crash()
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(latest(t.servers).isKilled).toBe(true)
    expect(t.servers).toHaveLength(1)
    expect(t.emitted).toHaveLength(count)
    expect(t.handlers['language:get-state']('ws-1')).toMatchObject({
      error: { code: 'STALE_WORKSPACE' },
    })
  })

  it('reports a missing bundle as failed', async () => {
    const directory = await temporaryDirectory()
    await writeFile(join(directory, 'package.json'), '{"version":"6.0.3"}')
    expect(resolveServerBundle(() => directory)).toBeNull()

    const root = await temporaryDirectory()
    await writeFile(join(root, 'a.ts'), '')
    const fake = fakeContext(root)
    const launch = vi.fn()
    const service = createLanguageService(fake.context, {
      findBundle: () => resolveServerBundle(() => directory),
      launch,
    })
    await service.handlers['language:open-document']('ws-1', {
      path: 'a.ts',
      version: 1,
      content: '',
    })
    expect(service.handlers['language:get-state']('ws-1')).toMatchObject({
      value: { status: 'failed' },
    })
    expect(launch).not.toHaveBeenCalled()
  })
})

describe('folder trust', () => {
  const answering = () => {
    let grant: (answer: number) => void = () => undefined
    const answer = () => new Promise<number>((resolve) => (grant = resolve))
    return { answer, grant: (button: number) => grant(button) }
  }

  it('asks once for concurrent documents and starts after the grant', async () => {
    const t = await setup()
    await writeFile(join(t.root, 'b.ts'), '')
    const dialog = answering()
    t.state.answer = dialog.answer
    await Promise.all([t.open(), t.open('', 2, 'b.ts')])
    expect(t.state.questions).toHaveLength(1)
    expect(t.state.questions[0]).toMatchObject({
      buttons: ['Trust Folder', 'Cancel'],
      defaultId: 1,
      cancelId: 1,
    })
    expect(t.servers).toHaveLength(0)
    dialog.grant(0)
    await t.ready()
    expect(t.servers).toHaveLength(1)
    const opened = latest(t.servers).received.filter(
      (message) => message.method === 'textDocument/didOpen',
    )
    expect(opened).toHaveLength(2)
  })

  it('never starts without trust and does not ask again until a restart', async () => {
    for (const refusal of [1, null]) {
      const t = await setup()
      t.state.answer = () => Promise.resolve(refusal)
      await t.open()
      await vi.waitFor(() => expect(t.statuses()).toEqual(['failed']))
      expect(t.emitted.at(-1)?.payload.message).toBe(UNTRUSTED_MESSAGE)
      await t.open('const a = 2\n', 2)
      expect(t.state.questions).toHaveLength(1)
      expect(t.servers).toHaveLength(0)

      t.state.answer = () => Promise.resolve(0)
      t.handlers['language:restart']('ws-1')
      await t.ready()
      expect(t.state.questions).toHaveLength(2)
      expect(t.servers).toHaveLength(1)
    }
  })

  it('ignores an answer given after the folder closed and asks the next one again', async () => {
    const t = await setup()
    const dialog = answering()
    t.state.answer = dialog.answer
    await t.open()
    t.service.onWorkspaceClosed('ws-1')
    dialog.grant(0)
    await new Promise((resolve) => setTimeout(resolve, 5))
    expect(t.servers).toHaveLength(0)
    await t.open()
    expect(t.state.questions).toHaveLength(2)
  })

  it('keeps the built-in editor features only for an untrusted live folder', () => {
    expect(builtInMode(true, UNTRUSTED_MESSAGE)).toBe('syntax')
    expect(builtInMode(true, null)).toBe('off')
    expect(builtInMode(true, 'The language server stopped repeatedly.')).toBe('off')
    expect(builtInMode(false, null)).toBe('on')
  })
})

describe('adversarial input', () => {
  const timed = (action: () => void): number => {
    const start = performance.now()
    action()
    return performance.now() - start
  }

  it('sanitizes huge server texts quickly', () => {
    const sanitize = createSanitizer([{ path: 'C:\\Users\\me\\app', label: '.' }])
    for (const unit of ['[', '[a](file:', 'C:\\', '\\\\', "'C:\\", 'file://', 'c:/users/me/']) {
      const text = unit.repeat(Math.ceil(2_000_000 / unit.length))
      expect(
        timed(() => sanitize(text)),
        unit,
      ).toBeLessThan(1000)
    }
  })

  it('leaks no path that the input cut splits', () => {
    const sanitize = createSanitizer([{ path: 'C:\\Users\\me\\app', label: '.' }])
    // The long link shrinks, so that the text around the cut survives the output limit.
    const head = `[d](file:${'x'.repeat(4000)}) `
    for (const path of ['C:\\Users\\me\\app\\a.ts', '\\\\host\\share\\a.ts']) {
      for (let kept = 1; kept < path.length; kept += 1) {
        const padding = ' '.repeat(40_000 - head.length - kept)
        const result = sanitize(`${head}${padding}${path}`)
        expect(result, `${path} ${kept}`).not.toMatch(/Users|host|\\\\/)
      }
    }
  })

  it('finds the word before the cursor on a huge line quickly', () => {
    const line = `${'a'.repeat(1_000_000)} zał𝑥`
    expect(wordBefore(line, 1, line.length + 1)).toBe('zał𝑥')
    expect(timed(() => wordBefore(line, 1, 1_000_001))).toBeLessThan(500)
    expect(wordBefore('x.fo\nbar', 1, 5)).toBe('fo')
  })
})

describe('boundaries', () => {
  it('maps only URIs inside the folder', () => {
    const context = { root: 'C:\\work\\app', protectedDirectory: 'C:\\work\\app\\data' }
    expect(fromFileUri(context, 'file:///c%3A/Work/App/src/a.ts')).toBe('src/a.ts')
    for (const uri of [
      'file:///c%3A/work/other/a.ts',
      'file:///c%3A/work/app/../other.ts',
      'file:///c%3A/work/app/.git/config',
      'file:///c%3A/work/app/data/secret.ts',
      'file://server/share/a.ts',
      'https://example.com/a.ts',
    ]) {
      expect(fromFileUri(context, uri), uri).toBeNull()
    }
  })

  it('removes absolute paths from server texts', () => {
    const sanitize = createSanitizer([{ path: 'C:\\Users\\me\\app', label: '.' }])
    expect(sanitize('import("c:/users/me/app/src/x").T')).toBe('import("./src/x").T')
    expect(sanitize("Cannot read 'C:\\Users\\me\\my other\\y.ts'.")).toBe("Cannot read '…/y.ts'.")
    expect(sanitize('see C:/Users/me/tsconfig.json')).toBe('see …/tsconfig.json')
    expect(sanitize('[doc](file:///c%3A/Users/me/z.ts) https://example.com/a')).toBe(
      'doc https://example.com/a',
    )
    expect(sanitize('at \\\\host\\share\\q.ts')).toBe('at …/q.ts')
  })

  it('narrows a long completion list by what was typed', () => {
    const items = [
      ...Array.from({ length: 600 }, (_, index) => ({ label: `a${index}` })),
      { label: 'zebra', kind: 3, insertTextFormat: 2, insertText: 'zebra($1)' },
    ]
    const list = translateCompletion({ items }, 'zeb', (text) => text)
    expect(list).toMatchObject({
      isIncomplete: true,
      items: [{ label: 'zebra', kind: 'function', insertText: 'zebra' }],
    })
  })

  it('validates request arguments', () => {
    const valid = LANGUAGE_VALIDATORS['language:hover']
    const request = { path: 'a.ts', version: 1, position: { line: 1, column: 1 } }
    expect(valid(['ws', request])).toBe(true)
    expect(valid(['ws', { ...request, path: '../a.ts' }])).toBe(false)
    expect(valid(['ws', { ...request, path: 'C:/a.ts' }])).toBe(false)
    expect(valid(['ws', { ...request, position: { line: 0, column: 1 } }])).toBe(false)
    expect(valid(['ws', { ...request, extra: 1 }])).toBe(false)
  })
})
