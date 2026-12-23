/** Lets an AI agent carry out a task and moves the task along while it works. */
import {
  DEFAULT_TASK_EFFORT,
  TASK_AGENTS,
  TASK_EFFORTS,
  TASK_PROMPT_LIMIT,
  type TaskAgent,
  type TaskAgentDoneEvent,
  type TaskEffort,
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
  /** What the agent reported the last time it finished, kept for the next request. */
  readonly summary?: string
  /** Where the task goes back to when the run does not succeed. */
  readonly previous: TaskStatus
}

interface TaskAgentState {
  /** Installed agents. */
  readonly agents: readonly TaskAgent[]
  readonly agent: TaskAgent | null
  /** The model for that agent; `null` leaves it to the agent. */
  readonly model: string | null
  /** How hard the agent thinks about a task. */
  readonly effort: TaskEffort
  /** The task whose model picker is open. */
  readonly choosing: string | null
  /** By task id. Kept for this session only. */
  readonly runs: Readonly<Record<string, TaskRun>>

  detect(): Promise<void>
  setAgent(agent: TaskAgent, model?: string | null): void
  setEffort(effort: TaskEffort): void
  /**
   * Opens the model picker of a task. `chat` when there is no agent to run, so the task was
   * handed to the AI chat instead.
   */
  choose(taskId: string): Promise<'agent' | 'chat'>
  cancelChoice(): void
  /** `followUp` is what to do next with a task the agent already worked on. */
  implement(taskId: string, followUp?: string): Promise<'agent' | 'chat'>
  stop(taskId: string): void
  dismiss(taskId: string): void
}

const isActive = (run: TaskRun | undefined): boolean =>
  run?.state === 'starting' || run?.state === 'running'

export function taskPrompt(task: TaskItem, followUp?: string, summary?: string): string {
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
  const text = lines.join('\n')
  if (!followUp) return text.slice(0, TASK_PROMPT_LIMIT)

  const next = [
    '',
    '',
    'This task was already worked on, and those changes are in the folder. Build on them.',
    ...(summary ? [`Your last report: ${summary}`] : []),
    `Now do this: ${followUp}`,
  ]
    .join('\n')
    .slice(0, TASK_PROMPT_LIMIT)
  // A long description is cut before the new request is.
  return `${text.slice(0, TASK_PROMPT_LIMIT - next.length)}${next}`
}

/** The picked effort, or the default when the agent does not offer it. */
const effortFor = (agent: TaskAgent | null, effort: TaskEffort): TaskEffort =>
  agent === null || TASK_EFFORTS[agent].includes(effort) ? effort : DEFAULT_TASK_EFFORT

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
    model: null,
    effort: DEFAULT_TASK_EFFORT,
    choosing: null,
    runs: {},

    detect: async () => {
      if (!planeto.tasks?.runAgent) return
      const res = await planeto.ai?.listClis()
      if (!res?.ok) return
      const agents = TASK_AGENTS.filter((name) =>
        res.value.some((cli) => cli.installed && cli.command === name),
      )
      const current = get().agent
      const kept = current !== null && agents.includes(current)
      const agent = kept ? current : (agents[0] ?? null)
      set({
        agents,
        agent,
        model: kept ? get().model : null,
        effort: effortFor(agent, get().effort),
      })
    },

    setAgent: (agent, model = null) =>
      set({ agent, model, effort: effortFor(agent, get().effort) }),
    setEffort: (effort) => set({ effort }),

    choose: async (taskId) => {
      if (get().agent === null) await get().detect()
      if (!planeto.tasks?.runAgent || get().agent === null) {
        useTasksStore.getState().sendTaskToAi(taskId, 'implement')
        return 'chat'
      }
      if (!isActive(get().runs[taskId])) set({ choosing: taskId })
      return 'agent'
    },

    cancelChoice: () => set({ choosing: null }),

    implement: async (taskId, followUp) => {
      if (get().agent === null) await get().detect()
      set({ choosing: null })
      const task = findTask(taskId)
      if (!task || isActive(get().runs[taskId])) return 'agent'
      const api = planeto.tasks
      const { agent, model, effort } = get()
      if (!api?.runAgent || agent === null) {
        useTasksStore.getState().sendTaskToAi(taskId, 'implement')
        return 'chat'
      }

      const runId = `run-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
      const before = get().runs[taskId]
      const summary = before?.state === 'finished' ? before.line : before?.summary
      const run: TaskRun = {
        runId,
        state: 'starting',
        line: '',
        previous: task.status,
        ...(summary ? { summary } : {}),
      }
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
          ...(model ? { model } : {}),
          effort,
          prompt: taskPrompt(task, followUp, summary),
        })
        const current = get().runs[taskId]
        // The run may have ended, or the task been deleted, while the question was open.
        if (current?.runId !== runId || current.state !== 'starting') return 'agent'
        if (!res.ok) fail(res.error.message)
        else if (!res.value.started) {
          // Saying no leaves the result of the earlier run on screen.
          if (before) put(taskId, before)
          else remove(taskId)
        } else markRunning(taskId, current)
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
