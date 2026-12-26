/** Lets an AI agent carry out a task and moves the task along while it works. */
import {
  DEFAULT_TASK_EFFORT,
  TASK_AGENT_PROVIDERS,
  TASK_AGENTS,
  TASK_EFFORTS,
  TASK_PARALLEL_LIMIT,
  TASK_PROMPT_LIMIT,
  type TaskAgent,
  type TaskAgentDoneEvent,
  type TaskAgentRunRequest,
  type TaskEffort,
  type TaskItem,
  type TaskStatus,
} from '@shared/tasks'
import type { OperationResult } from '@shared/types'
import { create } from 'zustand'
import { tr } from '../i18n/tr'
import { planeto } from '../services/planeto'
import { useAiProvidersStore, type ActiveAiProvider } from './aiProvidersStore'
import { useTasksStore } from './tasksStore'
import { useWorkspaceStore } from './workspaceStore'

/** Who carries out a task, and how. */
export interface TaskChoice {
  readonly agent: TaskAgent
  /** The model for that agent; `null` leaves it to the agent. */
  readonly model: string | null
  /** How hard the agent thinks. Not every agent can be told. */
  readonly effort: TaskEffort
}

export interface TaskRun {
  readonly runId: string
  readonly state: 'starting' | 'running' | 'finished' | 'failed'
  readonly choice: TaskChoice
  /** The latest thing the agent said or did; after a failure, why it failed. */
  readonly line: string
  /** What the agent reported the last time it finished, kept for the next request. */
  readonly summary?: string
  /** What was asked for on top of the task, so the run can be repeated. */
  readonly followUp?: string
  /** Where the task goes back to when the run does not succeed. */
  readonly previous: TaskStatus
}

interface TaskAgentState {
  /** Installed agents. */
  readonly agents: readonly TaskAgent[]
  /** For checked tasks and tasks without a choice of their own. `null` without an agent. */
  readonly choice: TaskChoice | null
  /** Picked for one task, by task id. Read it through `choiceFor`. */
  readonly choices: Readonly<Record<string, TaskChoice>>
  /** Tasks checked to be carried out together. Read it through `selectedTasks`. */
  readonly selected: readonly string[]
  /** The task whose model picker is open. */
  readonly choosing: string | null
  /** By task id. Kept for this session only. */
  readonly runs: Readonly<Record<string, TaskRun>>

  detect(): Promise<void>
  /** Changes the choice of one task, or the shared one without `taskId`. */
  pick(patch: Partial<TaskChoice>, taskId?: string): void
  toggleSelected(taskId: string): void
  clearSelected(): void
  /** Starts an agent on every checked task. */
  implementSelected(): Promise<void>
  /**
   * Opens the model picker of a task. `chat` when there is no agent to run, so the task was
   * handed to the AI chat instead.
   */
  choose(taskId: string): Promise<void>
  cancelChoice(): void
  /** `followUp` is what to do next with a task the agent already worked on. */
  implement(taskId: string, followUp?: string): Promise<void>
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
const effortFor = (agent: TaskAgent, effort: TaskEffort): TaskEffort =>
  TASK_EFFORTS[agent].includes(effort) ? effort : DEFAULT_TASK_EFFORT

/** What was picked for the task, else what last worked on it, else the shared choice. */
export const choiceFor = (
  { agents, choice, choices, runs }: Pick<TaskAgentState, 'agents' | 'choice' | 'choices' | 'runs'>,
  taskId?: string,
): TaskChoice | null => {
  const own = taskId === undefined ? undefined : (choices[taskId] ?? runs[taskId]?.choice)
  return own && agents.includes(own.agent) ? own : choice
}

const findTask = (taskId: string): TaskItem | undefined =>
  useTasksStore.getState().tasks.find((t) => t.id === taskId)

const activeCount = (runs: Readonly<Record<string, TaskRun>>): number =>
  Object.values(runs).filter(isActive).length

/** The checked tasks that can still be started: in To Do and not being worked on. */
export const selectedTasks = (
  selected: readonly string[],
  tasks: readonly TaskItem[],
  runs: Readonly<Record<string, TaskRun>>,
): readonly TaskItem[] =>
  tasks.filter(
    (task) => selected.includes(task.id) && task.status === 'todo' && !isActive(runs[task.id]),
  )

/** Why agents cannot start on the open project now. */
const blocker = (): string | null => {
  const { project, openDocuments } = useWorkspaceStore.getState()
  if (project?.source !== 'live') return tr('Open a project folder first.')
  if (openDocuments.some((document) => document.isDirty)) {
    return tr('Save your changes first, so the AI works on the current files.')
  }
  return null
}

const newRun = (
  task: TaskItem,
  choice: TaskChoice,
  before?: TaskRun,
  followUp?: string,
): TaskRun => {
  const summary = before?.state === 'finished' ? before.line : before?.summary
  return {
    runId: `run-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    state: 'starting',
    choice,
    line: '',
    previous: task.status,
    ...(summary ? { summary } : {}),
    ...(followUp ? { followUp } : {}),
  }
}

let listening = false
/** The connected provider the shared choice was last matched to. */
let followed: ActiveAiProvider = 'demo'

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

  const fail = (taskId: string, run: TaskRun, line: string) =>
    put(taskId, { ...run, state: 'failed', line })

  /** Applies the answer to a start request to one of its runs. */
  const settle = (
    taskId: string,
    runId: string,
    before: TaskRun | undefined,
    res: OperationResult<{ readonly started: boolean }>,
  ) => {
    const current = get().runs[taskId]
    // The run may have ended, or the task been deleted, while the question was open.
    if (current?.runId !== runId || current.state !== 'starting') return
    if (!res.ok) fail(taskId, current, res.error.message)
    else if (!res.value.started) {
      // Saying no leaves the result of the earlier run on screen.
      if (before) put(taskId, before)
      else remove(taskId)
    } else markRunning(taskId, current)
  }

  const request = (
    workspaceId: string,
    { runId, choice: { agent, model, effort } }: TaskRun,
    prompt: string,
    images: TaskItem['images'],
  ): TaskAgentRunRequest => ({
    workspaceId,
    runId,
    agent,
    ...(model ? { model } : {}),
    ...(TASK_EFFORTS[agent].includes(effort) ? { effort } : {}),
    prompt,
    ...(images?.length ? { images } : {}),
  })

  /** Switches the shared choice to a newly connected provider, once its agent is installed. */
  const follow = () => {
    const { activeProvider } = useAiProvidersStore.getState()
    if (activeProvider === followed) return
    const agent = TASK_AGENTS.find((name) => TASK_AGENT_PROVIDERS[name] === activeProvider)
    if (agent && !get().agents.includes(agent)) return
    followed = activeProvider
    if (agent && get().choice?.agent !== agent) get().pick({ agent, model: null })
  }
  useAiProvidersStore.subscribe(follow)

  return {
    agents: [],
    choice: null,
    choices: {},
    selected: [],
    choosing: null,
    runs: {},

    detect: async () => {
      if (!planeto.tasks?.runAgent) return
      const res = await planeto.ai?.listClis()
      if (!res?.ok) return
      const agents = TASK_AGENTS.filter((name) =>
        res.value.some((cli) => cli.installed && cli.providerId === TASK_AGENT_PROVIDERS[name]),
      )
      const current = get().choice
      const [first] = agents
      set({ agents })
      if (first === undefined) set({ choice: null })
      else if (!current || !agents.includes(current.agent)) {
        get().pick({ agent: first, model: null })
      }
      follow()
    },

    pick: (patch, taskId) => {
      const current = choiceFor(get(), taskId)
      const agent = patch.agent ?? current?.agent
      if (agent === undefined) return
      const choice: TaskChoice = {
        agent,
        model: patch.model !== undefined ? patch.model : (current?.model ?? null),
        effort: effortFor(agent, patch.effort ?? current?.effort ?? DEFAULT_TASK_EFFORT),
      }
      if (taskId === undefined) set({ choice })
      else set(({ choices }) => ({ choices: { ...choices, [taskId]: choice } }))
    },
    toggleSelected: (taskId) => {
      const { selected, runs } = get()
      const kept = selectedTasks(selected, useTasksStore.getState().tasks, runs).map((t) => t.id)
      if (kept.includes(taskId)) set({ selected: kept.filter((id) => id !== taskId) })
      else if (kept.length < TASK_PARALLEL_LIMIT) set({ selected: [...kept, taskId] })
    },
    clearSelected: () => set({ selected: [] }),

    choose: async (taskId) => {
      if (get().choice === null) await get().detect()
      // Without an installed agent the picker says which ones to install.
      if (!isActive(get().runs[taskId])) set({ choosing: taskId })
    },

    cancelChoice: () => set({ choosing: null }),

    implement: async (taskId, followUp) => {
      if (get().choice === null) await get().detect()
      // The picker of another task stays open.
      if (get().choosing === taskId) set({ choosing: null })
      const task = findTask(taskId)
      if (!task || isActive(get().runs[taskId])) return
      const api = planeto.tasks
      const choice = choiceFor(get(), taskId)
      if (!api?.runAgent || choice === null) {
        set({ choosing: taskId })
        return
      }

      const before = get().runs[taskId]
      const run = newRun(task, choice, before, followUp)
      const workspaceId = useWorkspaceStore.getState().project?.id
      const blocked =
        blocker() ??
        (activeCount(get().runs) >= TASK_PARALLEL_LIMIT
          ? tr('AI is already working on as many tasks as it can.')
          : null)
      if (blocked !== null || workspaceId === undefined) {
        fail(taskId, run, blocked ?? tr('Open a project folder first.'))
      } else {
        listen()
        put(taskId, run)
        const prompt = taskPrompt(task, followUp, run.summary)
        const res = await api.runAgent(request(workspaceId, run, prompt, task.images))
        settle(taskId, run.runId, before, res)
      }
    },

    implementSelected: async () => {
      if (get().choice === null) await get().detect()
      const api = planeto.tasks
      const { choice, choices, selected, runs } = get()
      const tasks = selectedTasks(selected, useTasksStore.getState().tasks, runs)
      if (!api?.runAgents || choice === null || tasks.length === 0) return

      const starts = tasks.map((task) => {
        const before = runs[task.id]
        return { task, before, run: newRun(task, choice, before) }
      })
      const workspaceId = useWorkspaceStore.getState().project?.id
      const blocked =
        blocker() ??
        (activeCount(runs) + tasks.length > TASK_PARALLEL_LIMIT
          ? tr('AI is already working on as many tasks as it can.')
          : null)
      if (blocked !== null || workspaceId === undefined) {
        for (const { task, run } of starts) {
          fail(task.id, run, blocked ?? tr('Open a project folder first.'))
        }
        return
      }

      listen()
      for (const { task, run } of starts) put(task.id, run)
      // The shared choice replaces what was picked for these tasks before.
      const ids = tasks.map((task) => task.id)
      set({
        selected: [],
        choosing: null,
        choices: Object.fromEntries(Object.entries(choices).filter(([id]) => !ids.includes(id))),
      })
      const res = await api.runAgents(
        starts.map(({ task, run }) =>
          request(workspaceId, run, taskPrompt(task, undefined, run.summary), task.images),
        ),
      )
      for (const { task, before, run } of starts) settle(task.id, run.runId, before, res)
      // Checked again when nothing started, so they do not have to be picked again.
      if (!res.ok || !res.value.started) set({ selected: ids })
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
