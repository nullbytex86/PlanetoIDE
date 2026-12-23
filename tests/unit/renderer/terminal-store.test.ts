import type { PlanetoTerminalApi, TerminalDataEvent, TerminalExitEvent } from '@shared/terminal'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { splitInput, useTerminalStore } from '../../../src/renderer/state/terminalStore'
import { useWorkspaceStore } from '../../../src/renderer/state/workspaceStore'

const bridge = vi.hoisted(() => ({ terminal: undefined as PlanetoTerminalApi | undefined }))
vi.mock('../../../src/renderer/services/planeto', () => ({ planeto: bridge, isDesktop: true }))
// The real store talks to the whole preload API; only its \`project\` matters here.
vi.mock('../../../src/renderer/state/workspaceStore', async () => {
  const { create } = await import('zustand')
  return { useWorkspaceStore: create(() => ({ project: null })) }
})

let emitData: (event: TerminalDataEvent) => void
let emitExit: (event: TerminalExitEvent) => void
let api: ReturnType<typeof fakeApi>
let counter = 0

function fakeApi() {
  const ok = () => Promise.resolve({ ok: true as const, value: undefined })
  return {
    listProfiles: vi.fn(() =>
      Promise.resolve({
        ok: true as const,
        value: [{ id: 'powershell' as const, label: 'Windows PowerShell', isDefault: true }],
      }),
    ),
    create: vi.fn(() =>
      Promise.resolve({ ok: true as const, value: { id: `s${++counter}`, title: 'Shell' } }),
    ),
    write: vi.fn(ok),
    resize: vi.fn(ok),
    acknowledge: vi.fn(ok),
    close: vi.fn(ok),
    onData: (listener: (event: TerminalDataEvent) => void) => {
      emitData = listener
      return () => undefined
    },
    onExit: (listener: (event: TerminalExitEvent) => void) => {
      emitExit = listener
      return () => undefined
    },
  } satisfies PlanetoTerminalApi
}

function openFolder(id: string | null) {
  useWorkspaceStore.setState({
    project: id === null ? null : { id, name: 'folder', source: 'live' },
  })
}

const sink = () => ({ write: vi.fn((_data: string, done: () => void) => done()) })

/** The profiles, then the shell the user asks for. */
async function open() {
  await useTerminalStore.getState().start()
  await useTerminalStore.getState().createSession()
}

beforeEach(() => {
  api = fakeApi()
  bridge.terminal = api
  counter = 0
  openFolder(null)
  openFolder('w1')
})

describe('terminal store', () => {
  it('starts no shell until it is asked for one', async () => {
    await useTerminalStore.getState().start()
    await useTerminalStore.getState().start()
    expect(api.listProfiles).toHaveBeenCalledTimes(1)
    expect(api.create).not.toHaveBeenCalled()
    expect(useTerminalStore.getState()).toMatchObject({ tabs: [], activeId: null })

    await expect(useTerminalStore.getState().createSession()).resolves.toBe('s1')
    expect(useTerminalStore.getState()).toMatchObject({ activeId: 's1', isCreating: false })
  })

  it('acknowledges output after the emulator has processed it', async () => {
    await open()
    const emulator = sink()
    useTerminalStore.getState().attach('s1', emulator)
    expect(api.acknowledge).toHaveBeenLastCalledWith('w1', 's1', 0)

    emitData({ workspaceId: 'w1', sessionId: 's1', data: 'hello' })
    expect(emulator.write).toHaveBeenCalledWith('hello', expect.any(Function))
    expect(api.acknowledge).toHaveBeenLastCalledWith('w1', 's1', 5)

    emitData({ workspaceId: 'other', sessionId: 's1', data: 'stale' })
    expect(emulator.write).toHaveBeenCalledTimes(1)
  })

  it('keeps an exited tab and sends nothing more to it', async () => {
    await open()
    emitExit({ workspaceId: 'w1', sessionId: 's1', exitCode: 2 })
    expect(useTerminalStore.getState().tabs).toMatchObject([{ id: 's1', exitCode: 2 }])

    useTerminalStore.getState().write('s1', 'x')
    useTerminalStore.getState().closeSession('s1')
    expect(api.write).not.toHaveBeenCalled()
    expect(api.close).not.toHaveBeenCalled()
    expect(useTerminalStore.getState()).toMatchObject({ tabs: [], activeId: null })
  })

  it('selects a neighbour when the active terminal is closed', async () => {
    await open()
    await useTerminalStore.getState().createSession()
    useTerminalStore.getState().closeSession('s2')
    expect(api.close).toHaveBeenCalledWith('w1', 's2')
    expect(useTerminalStore.getState().activeId).toBe('s1')
  })

  it('forgets the sessions when the folder changes, also late answers', async () => {
    await open()
    const late = useTerminalStore.getState().createSession()
    openFolder('w2')
    await late
    expect(useTerminalStore.getState()).toMatchObject({
      workspaceId: 'w2',
      tabs: [],
      isCreating: false,
    })
  })

  it('splits long input without cutting a surrogate pair', () => {
    expect(splitInput('ab\u{1F600}c', 3)).toEqual(['ab', '\u{1F600}c'])
    expect(splitInput('')).toEqual([])
  })
})
