import { TERMINAL_INVOKE, TERMINAL_LIMITS } from '@shared/terminal'
import { describe, expect, it, vi } from 'vitest'
import type { ToolWorkspace } from '../../../src/main/core/tool-domain'
import { shellEnvironment } from '../../../src/main/terminal/environment'
import { createTerminalDomain } from '../../../src/main/terminal'
import {
  createProfileDetector,
  hasWslDistribution,
  type ResolvedProfile,
} from '../../../src/main/terminal/profiles'
import type { PtyProcess } from '../../../src/main/terminal/sessions'

const ROOT = 'C:\\project'
const SIZE = { cols: 80, rows: 24 }
const PROFILE: ResolvedProfile = {
  id: 'powershell',
  label: 'Windows PowerShell',
  isDefault: true,
  file: 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
  args: ['-NoLogo'],
}

function idlePty(): PtyProcess {
  const subscription = { dispose: () => undefined }
  return {
    pid: 1,
    onData: () => subscription,
    onExit: () => subscription,
    write: () => undefined,
    resize: () => undefined,
    pause: () => undefined,
    resume: () => undefined,
    kill: () => undefined,
  }
}

function setup(loadable = true) {
  let open: ToolWorkspace | null = {
    id: 'w1',
    root: ROOT,
    guard: null as never,
    mutate: (task) => task(),
  }
  const spawn = vi.fn(idlePty)
  const emit = vi.fn()
  const domain = createTerminalDomain(
    {
      getWorkspace: (id) => (open?.id === id ? open : null),
      emit,
      confirm: () => Promise.resolve(null),
      trash: () => Promise.resolve({ ok: true, value: undefined }),
    },
    {
      detectProfiles: () => Promise.resolve([PROFILE]),
      loadSpawn: () => (loadable ? spawn : null),
      environment: () => ({}),
      killProcess: () => undefined,
    },
  )
  const create = (workspaceId = 'w1') =>
    domain.handlers[TERMINAL_INVOKE.create](workspaceId, 'powershell', SIZE)
  const close = () => {
    open = null
    domain.onWorkspaceClosed('w1')
  }
  return { domain, spawn, emit, create, close }
}

describe('terminal domain', () => {
  it('starts a numbered shell in the folder', async () => {
    const { create, spawn } = setup()
    expect(await create()).toMatchObject({ ok: true, value: { title: 'Windows PowerShell' } })
    expect(await create()).toMatchObject({ ok: true, value: { title: 'Windows PowerShell 2' } })
    expect(spawn).toHaveBeenCalledWith(
      PROFILE.file,
      ['-NoLogo'],
      expect.objectContaining({ cwd: ROOT, cols: 80, rows: 24 }),
    )
  })

  it('lists profiles without their paths', async () => {
    const { domain } = setup()
    expect(await domain.handlers[TERMINAL_INVOKE.listProfiles]('w1')).toEqual({
      ok: true,
      value: [{ id: 'powershell', label: 'Windows PowerShell', isDefault: true }],
    })
  })

  it('limits the number of sessions, also for concurrent requests', async () => {
    const { create, spawn } = setup()
    const results = await Promise.all(
      Array.from({ length: TERMINAL_LIMITS.sessions + 1 }, () => create()),
    )
    expect(results.filter((result) => result.ok)).toHaveLength(TERMINAL_LIMITS.sessions)
    expect(results.at(-1)).toMatchObject({ ok: false, error: { code: 'NOT_AVAILABLE' } })
    expect(spawn).toHaveBeenCalledTimes(TERMINAL_LIMITS.sessions)
  })

  it('answers STALE_WORKSPACE for another folder', async () => {
    const { domain, create } = setup()
    const stale = { ok: false, error: { code: 'STALE_WORKSPACE' } }
    expect(await create('old')).toMatchObject(stale)
    expect(await domain.handlers[TERMINAL_INVOKE.write]('old', 's', 'x')).toMatchObject(stale)
  })

  it('starts nothing when the folder is closed during create', async () => {
    const { create, close, spawn } = setup()
    const pending = create()
    close()
    expect(await pending).toMatchObject({ ok: false, error: { code: 'STALE_WORKSPACE' } })
    expect(spawn).not.toHaveBeenCalled()
  })

  it('reports a fixed message when node-pty is missing or the shell fails', async () => {
    expect(await setup(false).create()).toMatchObject({
      ok: false,
      error: { code: 'NOT_AVAILABLE' },
    })
    const { create, spawn } = setup()
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    spawn.mockImplementationOnce(() => {
      throw new Error(`File not found: ${PROFILE.file}`)
    })
    expect(await create()).toEqual({
      ok: false,
      error: { code: 'NOT_AVAILABLE', message: 'The shell could not be started.' },
    })
    vi.restoreAllMocks()
  })

  it('validates arguments', () => {
    const { validators } = setup().domain
    expect(validators[TERMINAL_INVOKE.create](['w', 'powershell', SIZE])).toBe(true)
    expect(validators[TERMINAL_INVOKE.create](['w', 'zsh', SIZE])).toBe(true)
    expect(validators[TERMINAL_INVOKE.create](['w', 'tcsh', SIZE])).toBe(false)
    expect(validators[TERMINAL_INVOKE.create](['w', 'cmd', { cols: 1, rows: 24 }])).toBe(false)
    expect(validators[TERMINAL_INVOKE.create](['w', 'cmd', { ...SIZE, cwd: 'x' }])).toBe(false)
    expect(validators[TERMINAL_INVOKE.write](['w', 's', 'ls\r'])).toBe(true)
    const long = 'x'.repeat(TERMINAL_LIMITS.writeChars + 1)
    expect(validators[TERMINAL_INVOKE.write](['w', 's', long])).toBe(false)
    expect(validators[TERMINAL_INVOKE.acknowledge](['w', 's', 0])).toBe(true)
    expect(validators[TERMINAL_INVOKE.acknowledge](['w', 's', -1])).toBe(false)
    expect(validators[TERMINAL_INVOKE.close](['w'])).toBe(false)
  })
})

describe('terminal profiles', () => {
  const env = {
    SystemRoot: 'C:\\Windows',
    ProgramFiles: 'C:\\Program Files',
    Path: '.;tools;\\\\server\\share;C:\\project\\bin;"C:\\Tools"',
  }

  it('skips relative, UNC and in-folder PATH entries', async () => {
    const asked: string[] = []
    const detect = createProfileDetector({
      env,
      isFile: (path) => {
        asked.push(path)
        return path === 'C:\\Tools\\pwsh.exe' || path.endsWith('powershell.exe')
      },
      probeWsl: () => Promise.resolve(true),
    })
    expect(await detect(ROOT)).toMatchObject([
      { id: 'powershell', isDefault: true },
      { id: 'pwsh', isDefault: false, file: 'C:\\Tools\\pwsh.exe' },
    ])
    expect(asked.filter((path) => path.endsWith('pwsh.exe'))).toEqual([
      'C:\\Program Files\\PowerShell\\7\\pwsh.exe',
      'C:\\Tools\\pwsh.exe',
    ])
  })

  it('offers WSL only when the probe succeeds, and probes once', async () => {
    const probeWsl = vi.fn(() => Promise.resolve(false))
    const detect = createProfileDetector({ env, isFile: () => true, probeWsl })
    await detect(ROOT)
    expect((await detect(ROOT)).map((profile) => profile.id)).not.toContain('wsl')
    expect(probeWsl).toHaveBeenCalledTimes(1)
  })

  it('reads the UTF-16 list of distributions', () => {
    expect(hasWslDistribution(Buffer.from('\ufeffUbuntu\r\n', 'utf16le'))).toBe(true)
    expect(hasWslDistribution(Buffer.from('\r\n', 'utf16le'))).toBe(false)
  })

  it("removes the IDE's own variables from the environment", () => {
    expect(
      shellEnvironment({
        Path: 'C:\\x',
        ELECTRON_RUN_AS_NODE: '1',
        electron_renderer_url: 'http://localhost',
        NODE_OPTIONS: '--inspect',
        EMPTY: undefined,
      }),
    ).toEqual({ Path: 'C:\\x' })
  })
})
