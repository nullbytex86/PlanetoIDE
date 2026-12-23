/** Lets an AI agent carry out a task and moves the task along while it works. */
import {
  TASK_AGENTS,
  TASK_PROMPT_LIMIT,
  type TaskAgent,
  type TaskAgentDoneEvent,
  type TaskItem,
  type TaskStatus,
} from '@shared/tasks'
import { create } from 'zustand'
import { tr } from '../i18n/tr'
import { planeto } from '../services/planeto'
import { useTasksStore } from './tasksStore'
import { useWorkspaceStore } from './workspaceStore'

export interface TaskRun {
  readonly runId: string
  readonly state: 'starting' | 'running' | 'finished' | 'failed'
  /** The latest thing the agent said or did; after a failure, why it failed. */
  readonly line: string
  /** Where the task goes back to when the run does not succeed. */
  readonly previous: TaskStatus
}

interface TaskAgentState {
  /** Installed agents. */
  readonly agents: readonly TaskAgent[]
  readonly agent: TaskAgent | null
  /** By task id. Kept for this session only. */
  readonly runs: Readonly<Record<string, TaskRun>>

  detect(): Promise<void>
  setAgent(agent: TaskAgent): void
  /** `chat` when there is no agent to run, so the task was handed to the AI chat instead. */
  implement(taskId: string): Promise<'agent' | 'chat'>
  stop(taskId: string): void
  dismiss(taskId: string): void
}

const isActive = (run: TaskRun | undefined): boolean =>
  run?.state === 'starting' || run?.state === 'running'

export function taskPrompt(task: TaskItem): string {
  const lines = [
    'Implement the following task in the project in the current folder.',
    'Read CLAUDE.md or AGENTS.md first if there is one. Edit the files directly. Do not commit or push.',
    'Finish with a short summary of what you changed, written in the language of the task.',
    '',
    `Task: ${task.title}`,
    ...(task.description ? [`Description: ${task.description}`] : []),
    `Category: ${task.category}`,
    ...(task.relatedComponent ? [`Related component: ${task.relatedComponent}`] : []),
    ...(task.subtasks.length > 0
      ? ['Subtasks:', ...task.subtasks.map((s) => `- [${s.done ? 'x' : ' '}] ${s.title}`)]
      : []),
  ]
  return lines.join('\n').slice(0, TASK_PROMPT_LIMIT)
}

const findTask = (taskId: string): TaskItem | undefined =>
  useTasksStore.getState().tasks.find((t) => t.id === taskId)

let listening = false

export const useTaskAgentStore = create<TaskAgentState>()((set, get) => {
  const put = (taskId: string, run: TaskRun) =>
    set(({ runs }) => ({ runs: { ...runs, [taskId]: run } }))

  const remove = (taskId: string) =>
    set(({ runs }) => ({
      runs: Object.fromEntries(Object.entries(runs).filter(([id]) => id !== taskId)),
    }))

  const byRunId = (runId: string) =>
    Object.entries(get().runs).find(([, run]) => run.runId === runId && isActive(run))

  const markRunning = (taskId: string, run: TaskRun): TaskRun => {
    const previous = findTask(taskId)?.status ?? run.previous
    const running: TaskRun = { ...run, state: 'running', previous }
    put(taskId, running)
    useTasksStore.getState().moveTask(taskId, 'in-progress')
    return running
  }

  const onDone = ({ runId, ok, error }: TaskAgentDoneEvent) => {
    const entry = byRunId(runId)
    if (!entry) return
    const [taskId, found] = entry
    // A very short run can end before the answer to the request that started it arrives.
    const run = found.state === 'starting' ? markRunning(taskId, found) : found
    // A status the user picked in the meantime stays.
    if (findTask(taskId)?.status === 'in-progress') {
      useTasksStore.getState().moveTask(taskId, ok ? 'review' : run.previous)
    }
    put(taskId, {
      ...run,
      state: ok ? 'finished' : 'failed',
      line: ok ? run.line : (error ?? run.line),
    })
  }

  const listen = () => {
    const api = planeto.tasks
    if (listening || !api?.onAgentDone) return
    listening = true
    api.onAgentDone(onDone)
    api.onAgentProgress(({ runId, text }) => {
      const entry = byRunId(runId)
      if (entry) put(entry[0], { ...entry[1], line: text })
    })
    useTasksStore.subscribe(({ tasks }) => {
      for (const [taskId, run] of Object.entries(get().runs)) {
        if (tasks.some((t) => t.id === taskId)) continue
        if (isActive(run)) void api.stopAgent(run.runId)
        remove(taskId)
      }
    })
  }

  return {
    agents: [],
    agent: null,
    runs: {},

    detect: async () => {
      if (!planeto.tasks?.runAgent) return
      const res = await planeto.ai?.listClis()
      if (!res?.ok) return
      const agents = TASK_AGENTS.filter((name) =>
        res.value.some((cli) => cli.installed && cli.command === name),
      )
      const current = get().agent
      set({ agents, agent: current && agents.includes(current) ? current : (agents[0] ?? null) })
    },

    setAgent: (agent) => set({ agent }),

    implement: async (taskId) => {
      if (get().agent === null) await get().detect()
      const task = findTask(taskId)
      if (!task || isActive(get().runs[taskId])) return 'agent'
      const api = planeto.tasks
      const { agent } = get()
      if (!api?.runAgent || agent === null) {
        useTasksStore.getState().sendTaskToAi(taskId, 'implement')
        return 'chat'
      }

      const runId = `run-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
      const run: TaskRun = { runId, state: 'starting', line: '', previous: task.status }
      const fail = (line: string) => put(taskId, { ...run, state: 'failed', line })

      const { project, openDocuments } = useWorkspaceStore.getState()
      if (project?.source !== 'live') {
        fail(tr('Open a project folder first.'))
      } else if (openDocuments.some((document) => document.isDirty)) {
        fail(tr('Save your changes first, so the AI works on the current files.'))
      } else if (Object.values(get().runs).some(isActive)) {
        fail(tr('AI is already working on another task.'))
      } else {
        listen()
        put(taskId, run)
        const res = await api.runAgent({
          workspaceId: project.id,
          runId,
          agent,
          prompt: taskPrompt(task),
        })
        const current = get().runs[taskId]
        // The run may have ended, or the task been deleted, while the question was open.
        if (current?.runId !== runId || current.state !== 'starting') return 'agent'
        if (!res.ok) fail(res.error.message)
        else if (!res.value.started) remove(taskId)
        else markRunning(taskId, current)
      }
      return 'agent'
    },

    stop: (taskId) => {
      const run = get().runs[taskId]
      if (run && isActive(run)) void planeto.tasks?.stopAgent(run.runId)
    },

    dismiss: (taskId) => {
      if (!isActive(get().runs[taskId])) remove(taskId)
    },
  }
})
