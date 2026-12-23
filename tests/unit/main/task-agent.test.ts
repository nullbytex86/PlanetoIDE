import { tmpdir } from 'node:os'
import { TASKS_EVENT, TASKS_INVOKE, type TasksEventMap } from '@shared/tasks'
import { describe, expect, it, vi } from 'vitest'
import type { ToolContext } from '../../../src/main/core/tool-domain'
import { createTasksDomain } from '../../../src/main/tasks'
import { effortArgs, parseAgentLine, pickProgram, type AgentListeners } from '../../../src/main/tasks/agent'

const request = { workspaceId: 'w1', runId: 'r1', agent: 'claude', prompt: 'do it' } as const

function setup(answer: number | null = 0) {
  const emitted: [string, unknown][] = []
  const context = {
    getWorkspace: (id: string) => (id === 'w1' ? { id, root: 'C:\\project' } : null),
    emit: (channel: string, payload: unknown) => emitted.push([channel, payload]),
    confirm: vi.fn(() => Promise.resolve(answer)),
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

  it('runs one at a time and frees the slot when stopped', async () => {
    const { run, domain, kill, emitted } = setup()
    await run()

    expect((await run({ runId: 'r2' })).ok).toBe(false)

    await domain.handlers[TASKS_INVOKE.stopAgent]('r1')
    expect(kill).toHaveBeenCalledOnce()
    expect(emitted.at(-1)?.[1]).toMatchObject({ runId: 'r1', ok: false })
    expect((await run({ runId: 'r2' })).ok).toBe(true)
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
    expect(isValid([{ ...request, agent: 'codex', effort: 'max' }])).toBe(false)
  })

  it('passes the effort the way each agent expects it', () => {
    expect(effortArgs('claude', 'medium')).toEqual(['--effort', 'medium'])
    expect(effortArgs('codex', 'high')).toEqual(['-c', 'model_reasoning_effort=high'])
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

  it('skips the shell script npm puts next to the Windows shim', () => {
    expect(pickProgram('C:\\npm\\codex\r\nC:\\npm\\codex.cmd\r\n', 'win32')).toBe(
      'C:\\npm\\codex.cmd',
    )
  })
})
