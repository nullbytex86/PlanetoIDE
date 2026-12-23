import type { OperationResult } from './types'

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

export const TASKS_INVOKE = {
  load: 'tasks:load',
  save: 'tasks:save',
} as const

export const TASKS_INVOKE_ALLOWLIST = [TASKS_INVOKE.load, TASKS_INVOKE.save] as const

export interface TasksInvokeMap {
  [TASKS_INVOKE.load]: { args: []; result: OperationResult<TasksSnapshot> }
  [TASKS_INVOKE.save]: { args: [snapshot: TasksSnapshot]; result: OperationResult }
}

export interface PlanetoTasksApi {
  load(): Promise<OperationResult<TasksSnapshot>>
  save(snapshot: TasksSnapshot): Promise<OperationResult>
}
