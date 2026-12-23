import {
  EMPTY_TASKS_SNAPSHOT,
  TASKS_SCHEMA_VERSION,
  type TaskCategory,
  type TaskImage,
  type TaskItem,
  type TaskPriority,
  type TaskProject,
  type TaskStatus,
  type TasksSnapshot,
} from '@shared/tasks'
import { create } from 'zustand'
import { planeto } from '../services/planeto'
import { parseJson, readStorage, writeStorage } from '../services/storage'
import { useAiStore } from './aiStore'
import { tr } from '../i18n/tr'

const STORAGE_KEY = 'planeto.tasks'

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
}

async function persistSnapshot(snapshot: TasksSnapshot): Promise<void> {
  if (planeto.tasks) {
    await planeto.tasks.save(snapshot)
  } else {
    writeStorage(STORAGE_KEY, JSON.stringify(snapshot))
  }
}

export interface NewTaskInput {
  readonly title: string
  readonly description?: string
  readonly projectId?: string | null
  readonly status?: TaskStatus
  readonly priority?: TaskPriority
  readonly category?: TaskCategory
  readonly dueDate?: string
  readonly relatedComponent?: string
  readonly images?: readonly TaskImage[]
}

interface TasksState {
  readonly loaded: boolean
  readonly projects: readonly TaskProject[]
  readonly tasks: readonly TaskItem[]
  readonly selectedProjectId: string | 'all'
  readonly boardOpen: boolean
  /** The task open in the board's edit form. */
  readonly editingTaskId: string | null

  load(): Promise<void>
  setSelectedProject(projectId: string | 'all'): void
  setBoardOpen(open: boolean): void
  /** Opens the board with the edit form of this task; `null` closes the form. */
  editTask(id: string | null): void
  addProject(name: string, folderName?: string): TaskProject
  archiveProject(id: string): void
  addTask(input: NewTaskInput): TaskItem
  moveTask(id: string, status: TaskStatus): void
  updateTask(id: string, patch: Partial<Omit<TaskItem, 'id' | 'createdAt'>>): void
  addSubtask(taskId: string, title: string): void
  toggleSubtask(taskId: string, subtaskId: string): void
  deleteTask(id: string): void
  sendTaskToAi(taskId: string, action: 'ask' | 'plan' | 'implement'): void
}

export const useTasksStore = create<TasksState>()((set, get) => {
  const save = () => {
    const { projects, tasks } = get()
    void persistSnapshot({ version: TASKS_SCHEMA_VERSION, projects, tasks })
  }

  return {
    loaded: false,
    projects: [],
    tasks: [],
    selectedProjectId: 'all',
    boardOpen: false,
    editingTaskId: null,

    load: async () => {
      if (get().loaded) return
      if (planeto.tasks) {
        const res = await planeto.tasks.load()
        if (res.ok) {
          set({ loaded: true, projects: res.value.projects, tasks: res.value.tasks })
          return
        }
      }
      const parsed = parseJson(readStorage(STORAGE_KEY)) as Partial<TasksSnapshot> | null
      set({
        loaded: true,
        projects: Array.isArray(parsed?.projects) ? parsed.projects : EMPTY_TASKS_SNAPSHOT.projects,
        tasks: Array.isArray(parsed?.tasks) ? parsed.tasks : EMPTY_TASKS_SNAPSHOT.tasks,
      })
    },

    setSelectedProject: (selectedProjectId) => set({ selectedProjectId }),
    setBoardOpen: (boardOpen) =>
      set(boardOpen ? { boardOpen } : { boardOpen, editingTaskId: null }),
    editTask: (editingTaskId) =>
      set(editingTaskId === null ? { editingTaskId } : { editingTaskId, boardOpen: true }),

    addProject: (rawName, folderName) => {
      const project: TaskProject = {
        id: uid('proj'),
        name: rawName.trim() || 'Untitled Project',
        archived: false,
        ...(folderName ? { folderName } : {}),
        createdAt: Date.now(),
      }
      set(({ projects }) => ({ projects: [...projects, project] }))
      save()
      return project
    },

    archiveProject: (id) => {
      set(({ projects }) => ({
        projects: projects.map((p) => (p.id === id ? { ...p, archived: !p.archived } : p)),
      }))
      save()
    },

    addTask: (input) => {
      const task: TaskItem = {
        id: uid('task'),
        title: input.title.trim() || tr('Untitled Task'),
        description: input.description?.trim() ?? '',
        projectId: input.projectId ?? null,
        status: input.status ?? 'todo',
        priority: input.priority ?? 'medium',
        category: input.category ?? 'feature',
        ...(input.dueDate ? { dueDate: input.dueDate } : {}),
        ...(input.relatedComponent ? { relatedComponent: input.relatedComponent } : {}),
        createdAt: Date.now(),
        subtasks: [],
        ...(input.images?.length ? { images: input.images } : {}),
      }
      set(({ tasks }) => ({ tasks: [task, ...tasks] }))
      save()
      return task
    },

    moveTask: (id, status) => {
      set(({ tasks }) => ({
        tasks: tasks.map((t) => (t.id === id ? { ...t, status } : t)),
      }))
      save()
    },

    updateTask: (id, patch) => {
      set(({ tasks }) => ({
        tasks: tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)),
      }))
      save()
    },

    addSubtask: (taskId, title) => {
      const clean = title.trim()
      if (!clean) return
      set(({ tasks }) => ({
        tasks: tasks.map((t) =>
          t.id === taskId
            ? { ...t, subtasks: [...t.subtasks, { id: uid('sub'), title: clean, done: false }] }
            : t,
        ),
      }))
      save()
    },

    toggleSubtask: (taskId, subtaskId) => {
      set(({ tasks }) => ({
        tasks: tasks.map((t) =>
          t.id === taskId
            ? {
                ...t,
                subtasks: t.subtasks.map((s) => (s.id === subtaskId ? { ...s, done: !s.done } : s)),
              }
            : t,
        ),
      }))
      save()
    },

    deleteTask: (id) => {
      set(({ tasks }) => ({ tasks: tasks.filter((t) => t.id !== id) }))
      save()
    },

    sendTaskToAi: (taskId, action) => {
      const { tasks, projects } = get()
      const task = tasks.find((t) => t.id === taskId)
      if (!task) return
      const project = projects.find((p) => p.id === task.projectId)
      const ai = useAiStore.getState()
      ai.attachChip(
        {
          id: `task:${task.id}`,
          kind: 'task',
          label: tr('Task: {0}', task.title),
          detail: [project?.name, task.category, task.priority, task.relatedComponent]
            .filter(Boolean)
            .join(' · '),
          instructions: task.description || undefined,
        },
        true,
      )
      const verb =
        action === 'plan'
          ? tr('Create an implementation plan for')
          : action === 'implement'
            ? tr('Implement')
            : tr('Help me with')
      ai.reusePrompt(`${verb}: ${task.title}${task.description ? `\n\n${task.description}` : ''}`)
    },
  }
})
