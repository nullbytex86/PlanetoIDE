import { TERMINAL_LIMITS } from '@shared/terminal'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  chunkLength,
  createSessionManager,
  FLUSH_DELAY_MS,
  type PtyProcess,
  READY_TIMEOUT_MS,
} from '../../../src/main/terminal/sessions'

function fakePty() {
  let data: (chunk: string) => void = () => undefined
  let exit: (event: { exitCode: number }) => void = () => undefined
  const pty = {
    pid: 4321,
    onData: (listener: (chunk: string) => void) => {
      data = listener
      return { dispose: () => undefined }
    },
    onExit: (listener: (event: { exitCode: number }) => void) => {
      exit = listener
      return { dispose: () => undefined }
    },
    write: vi.fn(),
    resize: vi.fn(),
    pause: vi.fn(),
    resume: vi.fn(),
    kill: vi.fn(),
  } satisfies PtyProcess
  return {
    pty,
    data: (chunk: string) => data(chunk),
    exit: (exitCode: number) => exit({ exitCode }),
  }
}

function setup() {
  const sent: string[] = []
  const exits: number[] = []
  const killProcess = vi.fn()
  let next = 0
  const manager = createSessionManager({
    emitData: (_workspace, _session, data) => sent.push(data),
    emitExit: (_workspace, _session, exitCode) => exits.push(exitCode),
    killProcess,
    createId: () => `session-${++next}`,
  })
  const start = (workspaceId = 'w1') => {
    const fake = fakePty()
    const session = manager.start({
      workspaceId,
      title: 'Shell',
      spawn: () => fake.pty,
      file: 'C:\\shell.exe',
      args: [],
      cwd: 'C:\\project',
      env: {},
      size: { cols: 80, rows: 24 },
    })
    return { ...fake, id: session.id }
  }
  return { manager, start, sent, exits, killProcess }
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('terminal sessions', () => {
  it('sends nothing until the first acknowledge', () => {
    const { manager, start, sent } = setup()
    const shell = start()
    expect(shell.pty.pause).toHaveBeenCalledTimes(1)

    shell.data('early')
    vi.advanceTimersByTime(FLUSH_DELAY_MS)
    expect(sent).toEqual([])

    expect(manager.acknowledge('w1', shell.id, 0).ok).toBe(true)
    expect(sent).toEqual(['early'])
    expect(shell.pty.resume).toHaveBeenCalledTimes(1)
  })

  it('collects output for a few milliseconds', () => {
    const { manager, start, sent } = setup()
    const shell = start()
    manager.acknowledge('w1', shell.id, 0)

    shell.data('a')
    shell.data('b')
    expect(sent).toEqual([])
    vi.advanceTimersByTime(FLUSH_DELAY_MS)
    expect(sent).toEqual(['ab'])
  })

  it('refuses an acknowledge of more than was sent', () => {
    const { manager, start } = setup()
    const shell = start()
    expect(manager.acknowledge('w1', shell.id, 1)).toMatchObject({
      ok: false,
      error: { code: 'INVALID_ARGUMENT' },
    })
  })

  it('pauses above the backlog limit and resumes below the lower one', () => {
    const { manager, start, sent } = setup()
    const shell = start()
    manager.acknowledge('w1', shell.id, 0)
    shell.pty.pause.mockClear()
    shell.pty.resume.mockClear()

    const chunk = 'x'.repeat(TERMINAL_LIMITS.dataChars)
    const count = TERMINAL_LIMITS.pauseAboveChars / TERMINAL_LIMITS.dataChars
    for (let index = 0; index < count; index += 1) shell.data(chunk)
    expect(shell.pty.pause).not.toHaveBeenCalled()
    shell.data(chunk)
    expect(shell.pty.pause).toHaveBeenCalledTimes(1)

    const unacknowledged = sent.join('').length
    const stillHigh = unacknowledged - TERMINAL_LIMITS.resumeBelowChars
    manager.acknowledge('w1', shell.id, stillHigh)
    expect(shell.pty.resume).not.toHaveBeenCalled()
    manager.acknowledge('w1', shell.id, 1)
    expect(shell.pty.resume).toHaveBeenCalledTimes(1)
  })

  it('never splits a surrogate pair', () => {
    const { manager, start, sent } = setup()
    const shell = start()
    manager.acknowledge('w1', shell.id, 0)

    const data = `${'x'.repeat(TERMINAL_LIMITS.dataChars - 1)}\u{1F600}`
    shell.data(data)
    expect(sent).toEqual([data.slice(0, TERMINAL_LIMITS.dataChars - 1), '\u{1F600}'])
    expect(chunkLength('ab', 2)).toBe(2)
  })

  it('does not know sessions of another folder', () => {
    const { manager, start } = setup()
    const shell = start('w1')
    const notFound = { ok: false, error: { code: 'NOT_FOUND' } }

    expect(manager.write('w2', shell.id, 'x')).toMatchObject(notFound)
    expect(manager.resize('w2', shell.id, { cols: 10, rows: 10 })).toMatchObject(notFound)
    expect(manager.acknowledge('w2', shell.id, 0)).toMatchObject(notFound)
    expect(manager.close('w2', shell.id)).toMatchObject(notFound)
    expect(manager.write('w1', 'other', 'x')).toMatchObject(notFound)
    expect(shell.pty.write).not.toHaveBeenCalled()
  })

  it('applies a resize only once the shell has produced output', async () => {
    const { manager, start } = setup()
    const shell = start()
    manager.resize('w1', shell.id, { cols: 100, rows: 30 })
    expect(shell.pty.resize).not.toHaveBeenCalled()
    shell.data('prompt')
    await Promise.resolve()
    expect(shell.pty.resize).toHaveBeenCalledWith(100, 30)
  })

  it('reports the rest of the output and then the exit', () => {
    const { manager, start, sent, exits } = setup()
    const shell = start()
    shell.data('bye')
    shell.exit(3)
    expect(shell.pty.kill).toHaveBeenCalledTimes(1)
    expect(exits).toEqual([])

    manager.acknowledge('w1', shell.id, 0)
    expect(sent).toEqual(['bye'])
    expect(exits).toEqual([3])
    expect(manager.count).toBe(0)
    expect(manager.write('w1', shell.id, 'x').ok).toBe(false)
  })

  it('kills a closed session and still reports its exit', () => {
    const { manager, start, sent, exits, killProcess } = setup()
    const shell = start()
    manager.acknowledge('w1', shell.id, 0)
    shell.data('prompt')
    expect(manager.close('w1', shell.id).ok).toBe(true)
    expect(shell.pty.kill).toHaveBeenCalledTimes(1)
    expect(killProcess).not.toHaveBeenCalled()
    expect(manager.count).toBe(0)

    vi.advanceTimersByTime(FLUSH_DELAY_MS)
    shell.data('late')
    shell.exit(1)
    expect(sent).toEqual([])
    expect(exits).toEqual([1])
  })

  it('kills the process of a shell that stays without output', () => {
    const { manager, start, killProcess } = setup()
    const silent = start()
    const late = start()
    manager.close('w1', silent.id)
    manager.close('w1', late.id)
    expect(silent.pty.resume).toHaveBeenCalled()
    expect(silent.pty.kill).toHaveBeenCalled()

    late.data('banner')
    expect(killProcess).not.toHaveBeenCalled()
    vi.advanceTimersByTime(READY_TIMEOUT_MS)
    expect(killProcess).toHaveBeenCalledTimes(1)
  })

  it('sends no events after the folder is closed', () => {
    const { manager, start, sent, exits } = setup()
    const closedEarlier = start()
    manager.close('w1', closedEarlier.id)
    const shell = start()
    const other = start('w2')
    manager.acknowledge('w1', shell.id, 0)
    shell.data('pending')

    manager.closeWorkspace('w1')
    vi.advanceTimersByTime(FLUSH_DELAY_MS)
    shell.data('late')
    shell.exit(0)
    closedEarlier.exit(0)

    expect(sent).toEqual([])
    expect(exits).toEqual([])
    expect(shell.pty.kill).toHaveBeenCalled()
    expect(other.pty.kill).not.toHaveBeenCalled()
    expect(manager.count).toBe(1)
  })
})
