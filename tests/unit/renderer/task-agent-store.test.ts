/** @vitest-environment jsdom */
import type { TaskAgentDoneEvent } from '@shared/tasks'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({
  done: undefined as ((event: TaskAgentDoneEvent) => void) | undefined,
  runAgent: vi.fn(),
  stopAgent: vi.fn(),
}))

vi.mock('../../../src/renderer/services/planeto', () => ({
  isDesktop: false,
  planeto: {
    tasks: {
      load: vi.fn(),
      save: vi.fn(),
      runAgent: api.runAgent,
      stopAgent: api.stopAgent,
      onAgentProgress: () => () => undefined,
      onAgentDone: (listener: (event: TaskAgentDoneEvent) => void) => {
        api.done = listener
        return () => undefined
      },
    },
    ai: {
      listClis: () =>
        Promise.resolve({ ok: true, value: [{ command: 'claude', installed: true }] }),
    },
  },
}))

const { useTaskAgentStore } = await import('../../../src/renderer/state/taskAgentStore')
const { useTasksStore } = await import('../../../src/renderer/state/tasksStore')
const { useWorkspaceStore } = await import('../../../src/renderer/state/workspaceStore')

const status = (id: string) => useTasksStore.getState().tasks.find((t) => t.id === id)?.status
const run = (id: string) => useTaskAgentStore.getState().runs[id]
const runIdOf = (id: string) => run(id)?.runId ?? ''
const implement = (id: string) => useTaskAgentStore.getState().implement(id)

describe('implementing a task with an agent', () => {
  let id = ''

  beforeEach(() => {
    api.runAgent.mockReset().mockResolvedValue({ ok: true, value: { started: true } })
    api.stopAgent.mockReset()
    useTaskAgentStore.setState({ runs: {}, choosing: null, model: null, effort: 'medium' })
    useTasksStore.setState({ loaded: true, tasks: [], projects: [] })
    useWorkspaceStore.setState({
      project: { id: 'w1', source: 'live' } as never,
      openDocuments: [],
    })
    id = useTasksStore.getState().addTask({ title: 'Dark mode', status: 'todo' }).id
  })

  it('moves the task to in progress and then to review', async () => {
    await implement(id)
    expect(status(id)).toBe('in-progress')

    api.done?.({ runId: runIdOf(id), ok: true })
    expect(status(id)).toBe('review')
    expect(run(id)?.state).toBe('finished')
  })

  it('puts the task back when the agent fails', async () => {
    await implement(id)

    api.done?.({ runId: runIdOf(id), ok: false, error: 'No access' })
    expect(status(id)).toBe('todo')
    expect(run(id)).toMatchObject({ state: 'failed', line: 'No access' })
  })

  it('keeps a status the user picked while the agent worked', async () => {
    await implement(id)
    useTasksStore.getState().moveTask(id, 'completed')

    api.done?.({ runId: runIdOf(id), ok: true })
    expect(status(id)).toBe('completed')
  })

  it('handles a run that ends before the start is confirmed', async () => {
    api.runAgent.mockImplementation(({ runId }: { runId: string }) => {
      api.done?.({ runId, ok: true })
      return Promise.resolve({ ok: true, value: { started: true } })
    })

    await implement(id)
    expect(status(id)).toBe('review')
    expect(run(id)?.state).toBe('finished')
  })

  it('leaves the task alone when the user says no', async () => {
    api.runAgent.mockResolvedValue({ ok: true, value: { started: false } })

    await implement(id)
    expect(status(id)).toBe('todo')
    expect(run(id)).toBeUndefined()
  })

  it('asks for the model before starting', async () => {
    await useTaskAgentStore.getState().choose(id)
    expect(useTaskAgentStore.getState().choosing).toBe(id)
    expect(api.runAgent).not.toHaveBeenCalled()

    useTaskAgentStore.getState().setAgent('claude', 'opus')
    await implement(id)
    expect(api.runAgent).toHaveBeenCalledWith(expect.objectContaining({ model: 'opus' }))
    expect(useTaskAgentStore.getState().choosing).toBeNull()
  })

  it('runs with medium effort unless another one is picked', async () => {
    await implement(id)
    expect(api.runAgent).toHaveBeenLastCalledWith(expect.objectContaining({ effort: 'medium' }))
    api.done?.({ runId: runIdOf(id), ok: true })

    useTaskAgentStore.getState().setEffort('high')
    await implement(id)
    expect(api.runAgent).toHaveBeenLastCalledWith(expect.objectContaining({ effort: 'high' }))
  })

  it('sends what to do next together with the task', async () => {
    await implement(id)
    api.done?.({ runId: runIdOf(id), ok: true })

    await useTaskAgentStore.getState().implement(id, 'Also add a toggle')
    expect(api.runAgent).toHaveBeenLastCalledWith(
      expect.objectContaining({
        prompt: expect.stringContaining('Now do this: Also add a toggle') as string,
      }),
    )

    api.done?.({ runId: runIdOf(id), ok: false, error: 'No access' })
    expect(status(id)).toBe('review')
  })

  it('does not start over unsaved files', async () => {
    useWorkspaceStore.setState({ openDocuments: [{ isDirty: true }] as never })

    await implement(id)
    expect(api.runAgent).not.toHaveBeenCalled()
    expect(run(id)?.state).toBe('failed')
  })

  it('stops the agent when its task is deleted', async () => {
    await implement(id)
    const { runId } = run(id) ?? {}

    useTasksStore.getState().deleteTask(id)
    expect(api.stopAgent).toHaveBeenCalledWith(runId)
  })
})
