import type { AiProviderId } from './ai'
import type { OperationResult, Unsubscribe } from './types'

export const TASK_STATUSES = ['ideas', 'todo', 'in-progress', 'review', 'completed'] as const
export type TaskStatus = (typeof TASK_STATUSES)[number]

export const TASK_PRIORITIES = ['low', 'medium', 'high', 'critical'] as const
export type TaskPriority = (typeof TASK_PRIORITIES)[number]

export const TASK_CATEGORIES = [
  'feature',
  'bug',
  'design',
  'refactor',
  'performance',
  'documentation',
  'idea',
] as const
export type TaskCategory = (typeof TASK_CATEGORIES)[number]

export interface TaskSubtask {
  readonly id: string
  readonly title: string
  readonly done: boolean
}

export interface TaskImage {
  readonly id: string
  readonly name: string
  /** The picture itself, as a `data:image/...` URL. */
  readonly dataUrl: string
}

export const TASK_IMAGE_LIMIT = 6

/** Largest tasks file that is saved, photos included. */
export const TASKS_MAX_BYTES = 32 * 1024 * 1024

export interface TaskProject {
  readonly id: string
  readonly name: string
  readonly archived: boolean
  readonly folderName?: string
  readonly createdAt: number
}

export interface TaskItem {
  readonly id: string
  readonly title: string
  readonly description: string
  readonly projectId: string | null
  readonly status: TaskStatus
  readonly priority: TaskPriority
  readonly category: TaskCategory
  readonly dueDate?: string
  readonly createdAt: number
  readonly subtasks: readonly TaskSubtask[]
  readonly images?: readonly TaskImage[]
  readonly relatedComponent?: string
}

export const TASKS_SCHEMA_VERSION = 1

export interface TasksSnapshot {
  readonly version: typeof TASKS_SCHEMA_VERSION
  readonly projects: readonly TaskProject[]
  readonly tasks: readonly TaskItem[]
}

export const EMPTY_TASKS_SNAPSHOT: TasksSnapshot = {
  version: TASKS_SCHEMA_VERSION,
  projects: [],
  tasks: [],
}

/** Terminal agents that can edit the project on their own. */
export const TASK_AGENTS = ['claude', 'codex', 'gemini'] as const
export type TaskAgent = (typeof TASK_AGENTS)[number]

/** The AI provider each agent belongs to. */
export const TASK_AGENT_PROVIDERS: Readonly<Record<TaskAgent, AiProviderId>> = {
  claude: 'anthropic',
  codex: 'openai',
  gemini: 'gemini',
}

/** Models that can be picked for an agent. Without one the agent uses its own default. */
export const TASK_MODELS: Readonly<Record<TaskAgent, readonly string[]>> = {
  claude: ['opus', 'sonnet', 'haiku'],
  codex: [],
  gemini: [],
}

export type TaskEffort = 'low' | 'medium' | 'high' | 'xhigh' | 'max'

/** How hard an agent can be told to think. Matches what each CLI actually accepts. */
export const TASK_EFFORTS: Readonly<Record<TaskAgent, readonly TaskEffort[]>> = {
  claude: ['low', 'medium', 'high', 'xhigh', 'max'],
  codex: ['low', 'medium', 'high', 'xhigh'],
  gemini: ['low', 'medium', 'high', 'xhigh'],
}

export const DEFAULT_TASK_EFFORT: TaskEffort = 'medium'

export const TASK_PROMPT_LIMIT = 20_000

/** Most agents that can work at the same time. */
export const TASK_PARALLEL_LIMIT = 4

export interface TaskAgentRunRequest {
  readonly workspaceId: string
  readonly runId: string
  readonly agent: TaskAgent
  /** One of `TASK_MODELS` for this agent. */
  readonly model?: string
  /** One of `TASK_EFFORTS` for this agent. */
  readonly effort?: TaskEffort
  readonly prompt: string
  /** The photos of the task, for the agent to look at. */
  readonly images?: readonly TaskImage[]
}

export interface TaskAgentProgressEvent {
  readonly runId: string
  readonly text: string
}

export interface TaskAgentDoneEvent {
  readonly runId: string
  readonly ok: boolean
  readonly error?: string
}

export const TASKS_INVOKE = {
  load: 'tasks:load',
  save: 'tasks:save',
  runAgent: 'tasks:run-agent',
  runAgents: 'tasks:run-agents',
  stopAgent: 'tasks:stop-agent',
} as const

export const TASKS_EVENT = {
  agentProgress: 'tasks:agent-progress',
  agentDone: 'tasks:agent-done',
} as const

export const TASKS_INVOKE_ALLOWLIST = [
  TASKS_INVOKE.load,
  TASKS_INVOKE.save,
  TASKS_INVOKE.runAgent,
  TASKS_INVOKE.runAgents,
  TASKS_INVOKE.stopAgent,
] as const

export interface TasksInvokeMap {
  [TASKS_INVOKE.load]: { args: []; result: OperationResult<TasksSnapshot> }
  [TASKS_INVOKE.save]: { args: [snapshot: TasksSnapshot]; result: OperationResult }
  /** `started: false` when the user said no in the confirmation dialog. */
  [TASKS_INVOKE.runAgent]: {
    args: [request: TaskAgentRunRequest]
    result: OperationResult<{ readonly started: boolean }>
  }
  /** Several tasks in one project with the same agent, confirmed once. */
  [TASKS_INVOKE.runAgents]: {
    args: [requests: readonly TaskAgentRunRequest[]]
    result: OperationResult<{ readonly started: boolean }>
  }
  [TASKS_INVOKE.stopAgent]: { args: [runId: string]; result: OperationResult }
}

export interface TasksEventMap {
  [TASKS_EVENT.agentProgress]: { args: [event: TaskAgentProgressEvent] }
  [TASKS_EVENT.agentDone]: { args: [event: TaskAgentDoneEvent] }
}

export interface PlanetoTasksApi {
  load(): Promise<OperationResult<TasksSnapshot>>
  save(snapshot: TasksSnapshot): Promise<OperationResult>
  runAgent(request: TaskAgentRunRequest): Promise<OperationResult<{ readonly started: boolean }>>
  runAgents(
    requests: readonly TaskAgentRunRequest[],
  ): Promise<OperationResult<{ readonly started: boolean }>>
  stopAgent(runId: string): Promise<OperationResult>
  onAgentProgress(listener: (event: TaskAgentProgressEvent) => void): Unsubscribe
  onAgentDone(listener: (event: TaskAgentDoneEvent) => void): Unsubscribe
}
