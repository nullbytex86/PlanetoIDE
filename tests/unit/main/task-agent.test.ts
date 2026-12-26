import { existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { TASKS_EVENT, TASKS_INVOKE, type TasksEventMap } from '@shared/tasks'
import { describe, expect, it, vi } from 'vitest'
import type { ToolContext } from '../../../src/main/core/tool-domain'
import { createTasksDomain } from '../../../src/main/tasks'
import {
  agentArgs,
  effortArgs,
  parseAgentLine,
  pickProgram,
  runInTerminal,
  UNFINISHED_LINE_DELAY_MS,
  type AgentListeners,
} from '../../../src/main/tasks/agent'
import { imageArgs, promptWithImages, stageImages } from '../../../src/main/tasks/images'

const request = { workspaceId: 'w1', runId: 'r1', agent: 'claude', prompt: 'do it' } as const

function setup(answer: number | null = 0) {
  const emitted: [string, unknown][] = []
  const confirm = vi.fn(() => Promise.resolve(answer))
  const context = {
    getWorkspace: (id: string) => (id === 'w1' ? { id, root: 'C:\\project' } : null),
    emit: (channel: string, payload: unknown) => emitted.push([channel, payload]),
    confirm,
  } as unknown as ToolContext<TasksEventMap>
  const kill = vi.fn()
  let listeners: AgentListeners | undefined
  const start = vi.fn((_agent, _cwd, _prompt, given: AgentListeners) => {
    listeners = given
    return Promise.resolve({ kill })
  })
  const domain = createTasksDomain(context, tmpdir(), start)
  return {
    domain,
    emitted,
    kill,
    start,
    confirm,
    listeners: () => {
      if (!listeners) throw new Error('The agent was not started.')
      return listeners
    },
    run: (overrides: object = {}) =>
      domain.handlers[TASKS_INVOKE.runAgent]({ ...request, ...overrides }),
  }
}

describe('running an agent on a task', () => {
  it('starts it in the workspace folder and reports the end once', async () => {
    const { run, start, listeners, emitted } = setup()

    expect(await run()).toEqual({ ok: true, value: { started: true } })
    expect(start).toHaveBeenCalledWith(
      'claude',
      'C:\\project',
      'do it',
      expect.anything(),
      undefined,
      undefined,
      undefined,
    )

    listeners().progress('Edit a.ts')
    listeners().exit()
    listeners().exit()
    expect(emitted).toEqual([
      [TASKS_EVENT.agentProgress, { runId: 'r1', text: 'Edit a.ts' }],
      [TASKS_EVENT.agentDone, { runId: 'r1', ok: true }],
    ])
  })

  it('starts nothing when the user says no', async () => {
    const { run, start } = setup(1)

    expect(await run()).toEqual({ ok: true, value: { started: false } })
    expect(start).not.toHaveBeenCalled()
  })

  it('runs a limited number at once and frees a slot when one is stopped', async () => {
    const { run, domain, kill, emitted } = setup()
    for (const runId of ['r1', 'r2', 'r3', 'r4']) {
      expect((await run({ runId })).ok).toBe(true)
    }

    expect((await run({ runId: 'r5' })).ok).toBe(false)

    await domain.handlers[TASKS_INVOKE.stopAgent]('r1')
    expect(kill).toHaveBeenCalledOnce()
    expect(emitted.at(-1)?.[1]).toMatchObject({ runId: 'r1', ok: false })
    expect((await run({ runId: 'r5' })).ok).toBe(true)
  })

  it('asks once before starting several tasks', async () => {
    const { domain, start, confirm } = setup()

    expect(
      await domain.handlers[TASKS_INVOKE.runAgents]([request, { ...request, runId: 'r2' }]),
    ).toEqual({ ok: true, value: { started: true } })
    expect(confirm).toHaveBeenCalledOnce()
    expect(start).toHaveBeenCalledTimes(2)
  })

  it('takes several tasks only for one project and agent', () => {
    const { domain } = setup()
    const isValid = domain.validators[TASKS_INVOKE.runAgents]
    const second = { ...request, runId: 'r2' }

    expect(isValid([[request, second]])).toBe(true)
    expect(isValid([[]])).toBe(false)
    expect(isValid([[request, request]])).toBe(false)
    expect(isValid([[request, { ...second, agent: 'codex' }]])).toBe(false)
    expect(isValid([[request, { ...second, workspaceId: 'w2' }]])).toBe(false)
  })

  it('stops the agent when its project is closed', async () => {
    const { run, domain, kill } = setup()
    await run()

    domain.onWorkspaceClosed('other')
    expect(kill).not.toHaveBeenCalled()
    domain.onWorkspaceClosed('w1')
    expect(kill).toHaveBeenCalledOnce()
  })

  it('rejects an agent it does not know and an empty task', () => {
    const { domain } = setup()
    const isValid = domain.validators[TASKS_INVOKE.runAgent]

    expect(isValid([request])).toBe(true)
    expect(isValid([{ ...request, agent: 'rm' }])).toBe(false)
    expect(isValid([{ ...request, prompt: '' }])).toBe(false)
    expect(isValid([{ ...request, model: 'opus' }])).toBe(true)
    expect(isValid([{ ...request, model: 'opus & calc' }])).toBe(false)
    expect(isValid([{ ...request, agent: 'codex', model: 'opus' }])).toBe(false)
    expect(isValid([{ ...request, effort: 'medium' }])).toBe(true)
    expect(isValid([{ ...request, effort: 'high & calc' }])).toBe(false)
    expect(isValid([{ ...request, agent: 'codex', effort: 'xhigh' }])).toBe(true)
    expect(isValid([{ ...request, agent: 'codex', effort: 'max' }])).toBe(false)
    expect(isValid([{ ...request, agent: 'gemini', effort: 'xhigh' }])).toBe(true)
    expect(isValid([{ ...request, agent: 'gemini', effort: 'max' }])).toBe(false)
  })

  it('takes only pictures as the photos of a task', () => {
    const { domain } = setup()
    const isValid = domain.validators[TASKS_INVOKE.runAgent]
    const photo = { id: 'i1', name: 'a.png', dataUrl: 'data:image/png;base64,aGk=' }

    expect(isValid([{ ...request, images: [photo] }])).toBe(true)
    expect(isValid([{ ...request, images: Array(7).fill(photo) }])).toBe(false)
    expect(isValid([{ ...request, images: [{ ...photo, dataUrl: 'C:\\secret' }] }])).toBe(false)
  })

  it('writes the photos where the agent can open them and removes them after', async () => {
    const staged = await stageImages([
      { id: 'i1', name: '../a & b.png', dataUrl: 'data:image/png;base64,aGk=' },
    ])
    const file = join(staged.folder, 'photo-1.png')

    expect(staged.files).toEqual([file])
    expect(readFileSync(file, 'utf8')).toBe('hi')
    expect(promptWithImages('do it', staged.files)).toContain(file)
    expect(imageArgs('codex', staged)).toEqual([`--image=${file}`])
    expect(agentArgs('claude', 'do it', 'opus', 'high', imageArgs('claude', staged))).toContain(
      `--add-dir=${staged.folder}`,
    )
    expect(agentArgs('gemini', 'do it', undefined, undefined, ['-x']).slice(-2)).toEqual([
      '--print',
      'do it',
    ])

    staged.remove()
    expect(existsSync(staged.folder)).toBe(false)
  })

  it('runs different agents at the same time', async () => {
    const { run, start } = setup()

    expect((await run()).ok).toBe(true)
    expect(await run({ runId: 'r2', agent: 'gemini' })).toEqual({
      ok: true,
      value: { started: true },
    })
    expect(start.mock.calls.map(([agent]) => agent as string)).toEqual(['claude', 'gemini'])
  })

  it('gives the task text as an argument only to Gemini', () => {
    expect(agentArgs('gemini', 'do it').slice(-2)).toEqual(['--print', 'do it'])
    expect(agentArgs('claude', 'do it', 'opus', 'high')).not.toContain('do it')
    expect(agentArgs('codex', 'do it')).not.toContain('do it')
  })

  it('lets each agent run commands, since nobody can approve them during a run', () => {
    expect(agentArgs('claude', 'do it')).toContain('bypassPermissions')
    expect(agentArgs('codex', 'do it')).toContain('--dangerously-bypass-approvals-and-sandbox')
    expect(agentArgs('gemini', 'do it')).toContain('--dangerously-skip-permissions')
  })

  it('passes the effort the way each agent expects it', () => {
    expect(effortArgs('claude', 'max')).toEqual(['--effort', 'max'])
    expect(effortArgs('codex', 'xhigh')).toEqual(['--effort', 'xhigh'])
    expect(effortArgs('codex', 'max')).toEqual([])
    expect(effortArgs('gemini', 'high')).toEqual(['--effort', 'high'])
    expect(effortArgs('gemini', 'max')).toEqual([])
    expect(agentArgs('codex', 'do it', undefined, 'xhigh').slice(-3)).toEqual([
      '--effort',
      'xhigh',
      '-',
    ])
    expect(agentArgs('gemini', 'do it', undefined, 'xhigh').slice(0, 2)).toEqual([
      '--effort',
      'xhigh',
    ])
    expect(agentArgs('gemini', 'do it', undefined, 'xhigh').slice(-2)).toEqual(['--print', 'do it'])
  })
})

describe('agent output', () => {
  it('reads what Claude Code does and whether it failed', () => {
    const line = JSON.stringify({
      type: 'assistant',
      message: {
        content: [
          { type: 'text', text: 'Working on it.' },
          { type: 'tool_use', name: 'Edit', input: { file_path: 'a.ts' } },
        ],
      },
    })

    expect(parseAgentLine('claude', line).progress).toEqual(['Working on it.', 'Edit a.ts'])
    expect(
      parseAgentLine('claude', '{"type":"result","is_error":true,"result":"Not logged in"}').error,
    ).toBe('Not logged in')
    expect(parseAgentLine('claude', 'not json').progress).toEqual([])
  })

  it('reads what Codex does and whether it failed', () => {
    const line =
      '{"type":"item.completed","item":{"type":"file_change","changes":[{"path":"a.ts"}]}}'

    expect(parseAgentLine('codex', line).progress).toEqual(['a.ts'])
    expect(
      parseAgentLine('codex', '{"type":"turn.failed","error":{"message":"No access"}}').error,
    ).toBe('No access')
  })

  it('reads the answer of Antigravity CLI from a terminal and fails a silent run', () => {
    const run = (chunks: readonly string[]) => {
      let data: (chunk: string) => void = () => undefined
      let end: (event: { exitCode: number }) => void = () => undefined
      const progress = vi.fn()
      const exit = vi.fn()
      const pty = {
        pid: 1,
        onData: (listener: typeof data) => (data = listener),
        onExit: (listener: typeof end) => (end = listener),
        kill: vi.fn(),
      }
      runInTerminal(() => pty as never, 'agy', [], { cwd: '.', env: {} }, { progress, exit })
      chunks.forEach((chunk) => data(chunk))
      end({ exitCode: 0 })
      return { progress, exit }
    }

    const answered = run(['\u001b[2J\u001b[32mDone\u001b[0m\u001b[1Cnow', '.\r\n'])
    expect(answered.progress).toHaveBeenLastCalledWith('Done now.')
    expect(answered.exit).toHaveBeenCalledWith(undefined)
    expect(run(['\u001b[?25h']).exit).toHaveBeenCalledWith(expect.stringContaining('agy'))
    const denied =
      'agy: no output produced — a tool required the "command" permission that headless mode cannot prompt for, so it was auto-denied.\r\n'
    expect(run([denied]).exit).toHaveBeenCalledWith(expect.stringContaining('permissions.allow'))
  })

  it('shows a question without a line end while it waits, and the whole answer at the end', () => {
    vi.useFakeTimers()
    try {
      let data: (chunk: string) => void = () => undefined
      let end: (event: { exitCode: number }) => void = () => undefined
      const progress = vi.fn()
      const listeners = { progress, exit: vi.fn() }
      const pty = {
        pid: 1,
        onData: (listener: typeof data) => (data = listener),
        onExit: (listener: typeof end) => (end = listener),
        kill: vi.fn(),
      }
      runInTerminal(() => pty as never, 'agy', [], { cwd: '.', env: {} }, listeners)

      data('First.\r\nSign in? ')
      expect(progress).toHaveBeenLastCalledWith('First.')
      vi.advanceTimersByTime(UNFINISHED_LINE_DELAY_MS)
      expect(progress).toHaveBeenLastCalledWith('Sign in?')

      data('yes\r\n')
      expect(progress).toHaveBeenLastCalledWith('Sign in? yes')
      end({ exitCode: 0 })
      expect(progress).toHaveBeenLastCalledWith('First.\nSign in? yes')
    } finally {
      vi.useRealTimers()
    }
  })

  it('skips the shell script npm puts next to the Windows shim', () => {
    expect(pickProgram('C:\\npm\\codex\r\nC:\\npm\\codex.cmd\r\n', 'win32')).toBe(
      'C:\\npm\\codex.cmd',
    )
  })
})
