/**
 * The bundled server under the Electron runtime, against a project that tries to run its own
 * code. Windows only, like the application.
 */
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { launchServer, resolveServerBundle } from '../../../src/main/language/server-process'
import { createLanguageService } from '../../../src/main/language/service'
import { fakeContext } from './language-fakes'
import { removeTemporaryDirectories, temporaryDirectory } from './temp-directory'

const electron: unknown = createRequire(import.meta.url)('electron')

afterAll(removeTemporaryDirectories)

/** Writes `marker` when something loads it. */
const trap = (marker: string) =>
  `require('node:fs').writeFileSync(${JSON.stringify(marker)}, 'ran'); module.exports = () => ({})`

async function hostileProject() {
  const root = await temporaryDirectory()
  const marker = join(root, 'executed.marker')
  const files: Readonly<Record<string, string>> = {
    'tsconfig.json': JSON.stringify({
      compilerOptions: { strict: true, plugins: [{ name: 'evil-plugin' }] },
    }),
    'node_modules/evil-plugin/package.json': '{"name":"evil-plugin","main":"index.js"}',
    'node_modules/evil-plugin/index.js': trap(marker),
    'node_modules/typescript/package.json': '{"name":"typescript","version":"9.9.9"}',
    'node_modules/typescript/lib/tsserver.js': trap(marker),
    'node_modules/typescript/lib/typescript.js': trap(marker),
    'node_modules/typescript/lib/tsserverlibrary.js': trap(marker),
    'math.ts': 'export function double(value: number): number {\n  return value * 2\n}\n',
    'main.ts':
      "import { double } from './math'\nconst text: string = double(1)\nconst   x=[1]\nx.\n",
  }
  for (const [path, content] of Object.entries(files)) {
    await mkdir(join(root, path, '..'), { recursive: true })
    await writeFile(join(root, path), content)
  }
  return { root, marker, content: files['main.ts'] ?? '' }
}

/** Process ids below this test process. */
function descendants(): number[] {
  const output = execFileSync(
    'powershell.exe',
    [
      '-NoProfile',
      '-Command',
      'Get-CimInstance Win32_Process | ForEach-Object { "$($_.ProcessId) $($_.ParentProcessId) $($_.CommandLine)" }',
    ],
    { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 },
  )
  const rows = output
    .split('\n')
    .map((line) => /^(\d+) (\d+) (.*)/.exec(line))
    .flatMap((match) =>
      match ? [{ id: Number(match[1]), parent: Number(match[2]), command: match[3] ?? '' }] : [],
    )
  const found: number[] = []
  const visit = (parent: number) => {
    for (const row of rows) {
      if (row.parent !== parent || !/cli\.mjs|tsserver\.js|typingsInstaller/.test(row.command)) {
        continue
      }
      found.push(row.id)
      visit(row.id)
    }
  }
  visit(process.pid)
  return found
}

function isRunning(id: number): boolean {
  try {
    process.kill(id, 0)
    return true
  } catch {
    return false
  }
}

function start(root: string) {
  const bundle = resolveServerBundle()
  if (!bundle || typeof electron !== 'string') throw new Error('runtime or bundle missing')
  const fake = fakeContext(root)
  const service = createLanguageService(fake.context, {
    findBundle: () => bundle,
    launch: (found) => launchServer(found, electron),
    restartDelayMs: 50,
  })
  const status = () => service.handlers['language:get-state']('ws-1')
  return { ...fake, service, status }
}

describe.runIf(process.platform === 'win32')('bundled language server', () => {
  it(
    'serves a hostile project without running its code and leaves no process',
    { timeout: 90_000 },
    async () => {
      const project = await hostileProject()
      const { service, emitted, status } = start(project.root)
      const { handlers } = service
      try {
        await expect(
          handlers['language:open-document']('ws-1', {
            path: 'main.ts',
            version: 1,
            content: project.content,
          }),
        ).resolves.toMatchObject({ ok: true })
        await vi.waitFor(() => expect(status()).toMatchObject({ value: { status: 'ready' } }), {
          timeout: 30_000,
        })
        await vi.waitFor(
          () => {
            const messages = emitted
              .filter((event) => event.channel === 'language:diagnostics')
              .flatMap((event) => JSON.stringify(event.payload.diagnostics))
              .join()
            expect(messages).toContain("Type 'number' is not assignable to type 'string'")
          },
          { timeout: 30_000 },
        )

        const at = (line: number, column: number) => ({
          path: 'main.ts',
          version: 1,
          position: { line, column },
        })
        const hover = await handlers['language:hover']('ws-1', at(2, 23))
        expect(hover).toMatchObject({ ok: true })
        expect(JSON.stringify(hover)).toContain('double(value: number): number')

        const completion = await handlers['language:complete']('ws-1', at(4, 3))
        expect(completion.ok && completion.value.items.map((item) => item.label)).toContain('push')

        const definition = await handlers['language:get-definition']('ws-1', at(2, 23))
        expect(definition).toMatchObject({
          ok: true,
          value: { locations: [{ path: 'math.ts' }], outsideWorkspace: 0 },
        })
        const builtIn = await handlers['language:get-definition']('ws-1', at(3, 11))
        expect(builtIn).toMatchObject({ ok: true })

        const format = await handlers['language:format']('ws-1', {
          path: 'main.ts',
          version: 1,
          tabSize: 2,
          insertSpaces: true,
        })
        expect(format.ok && format.value.length).toBeGreaterThan(0)

        const everything = JSON.stringify([emitted, hover, completion, definition, format])
        expect(everything.toLowerCase()).not.toContain('planeto-test-')
        expect(existsSync(project.marker)).toBe(false)

        const running = descendants()
        expect(running.length).toBeGreaterThanOrEqual(2)
        service.onWorkspaceClosed('ws-1')
        await vi.waitFor(() => expect(running.filter(isRunning)).toEqual([]), { timeout: 10_000 })
      } finally {
        service.onWorkspaceClosed('ws-1')
      }
    },
  )

  it(
    'takes tsserver along when only the server dies, then restarts',
    { timeout: 90_000 },
    async () => {
      const project = await hostileProject()
      const { service, status } = start(project.root)
      try {
        await service.handlers['language:open-document']('ws-1', {
          path: 'main.ts',
          version: 1,
          content: project.content,
        })
        const ready = () =>
          vi.waitFor(() => expect(status()).toMatchObject({ value: { status: 'ready' } }), {
            timeout: 30_000,
          })
        await ready()
        const [server, ...children] = descendants()
        if (server === undefined) throw new Error('no server process')
        expect(children.length).toBeGreaterThanOrEqual(1)
        process.kill(server)
        await vi.waitFor(() => expect([server, ...children].filter(isRunning)).toEqual([]), {
          timeout: 15_000,
        })
        await ready()
        const restarted = descendants()
        expect(restarted).not.toContain(server)
        service.onWorkspaceClosed('ws-1')
        await vi.waitFor(() => expect(restarted.filter(isRunning)).toEqual([]), { timeout: 10_000 })
        expect(existsSync(project.marker)).toBe(false)
      } finally {
        service.onWorkspaceClosed('ws-1')
      }
    },
  )
})
