import {
  TASK_CATEGORIES,
  TASK_PRIORITIES,
  TASK_STATUSES,
  type TaskCategory,
  type TaskPriority,
  type TaskStatus,
} from '@shared/tasks'
import { FolderPlus, LayoutDashboard, Pencil, Plus, Sparkles, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { cx } from '../../components/ui/cx'
import { IconButton } from '../../components/ui/IconButton'
import { useT } from '../../i18n'
import { useTaskAgentStore } from '../../state/taskAgentStore'
import { useTasksStore } from '../../state/tasksStore'
import { tr } from '../../i18n/tr'
import { TaskAiPanel, TaskBatchBar, TaskSelect } from './TaskAgent'
import { TaskGroups } from './TaskGroups'
import { TaskThumbnails } from './TaskImages'

const PRIORITY_BADGE: Readonly<Record<TaskPriority, string>> = {
  low: 'text-fg-secondary border-line',
  medium: 'text-accent-blue border-line',
  high: 'text-warning border-line',
  critical: 'text-error border-line',
}

export function TasksSidebar() {
  const t = useT()
  const projects = useTasksStore((state) => state.projects)
  const tasks = useTasksStore((state) => state.tasks)
  const selectedProjectId = useTasksStore((state) => state.selectedProjectId)
  const load = useTasksStore((state) => state.load)
  const setSelectedProject = useTasksStore((state) => state.setSelectedProject)
  const setBoardOpen = useTasksStore((state) => state.setBoardOpen)
  const addProject = useTasksStore((state) => state.addProject)
  const addTask = useTasksStore((state) => state.addTask)
  const moveTask = useTasksStore((state) => state.moveTask)
  const deleteTask = useTasksStore((state) => state.deleteTask)
  const editTask = useTasksStore((state) => state.editTask)
  const choose = useTaskAgentStore((state) => state.choose)

  const [addingProject, setAddingProject] = useState(false)
  const [projectName, setProjectName] = useState('')
  const [title, setTitle] = useState('')
  const [priority, setPriority] = useState<TaskPriority>('medium')
  const [category, setCategory] = useState<TaskCategory>('feature')

  useEffect(() => {
    void load()
  }, [load])

  const activeProjects = projects.filter((p) => !p.archived)
  const filtered =
    selectedProjectId === 'all'
      ? tasks
      : tasks.filter((task) => task.projectId === selectedProjectId)

  const createProject = () => {
    if (!projectName.trim()) return
    const p = addProject(projectName)
    setSelectedProject(p.id)
    setProjectName('')
    setAddingProject(false)
  }

  const createTask = () => {
    if (!title.trim()) return
    addTask({
      title,
      projectId: selectedProjectId === 'all' ? null : selectedProjectId,
      priority,
      category,
    })
    setTitle('')
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-line flex shrink-0 items-center justify-between gap-1 border-b px-2 py-1.5">
        <select
          aria-label={tr('Filter tasks by project')}
          value={selectedProjectId}
          onChange={(event) => setSelectedProject(event.target.value)}
          className="h-control border-line-control bg-input text-label text-fg min-w-0 flex-1 rounded-sm border px-1.5 outline-none"
        >
          <option value="all">{t('tasks.allProjects')}</option>
          {activeProjects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <IconButton
          label={t('tasks.newProject')}
          icon={FolderPlus}
          onClick={() => setAddingProject((v) => !v)}
        />
        <IconButton
          label={tr('Open Kanban Board')}
          icon={LayoutDashboard}
          onClick={() => setBoardOpen(true)}
        />
      </div>

      {addingProject && (
        <div className="border-line flex shrink-0 gap-1 border-b p-2">
          <input
            type="text"
            value={projectName}
            onChange={(event) => setProjectName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') createProject()
            }}
            placeholder={tr('Project name...')}
            aria-label={tr('New project name')}
            className="h-control border-line-control bg-input text-label text-fg min-w-0 flex-1 rounded-sm border px-2 outline-none"
          />
          <button
            type="button"
            onClick={createProject}
            className="h-control bg-accent-purple text-on-accent rounded-sm px-2 text-xs font-semibold"
          >
            {tr('Add')}
          </button>
        </div>
      )}

      <div className="border-line flex shrink-0 flex-col gap-1.5 border-b p-2">
        <div className="flex gap-1">
          <input
            type="text"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') createTask()
            }}
            placeholder={tr('Add a task...')}
            aria-label={tr('New task title')}
            className="h-control border-line-control bg-input text-label text-fg min-w-0 flex-1 rounded-sm border px-2 outline-none"
          />
          <IconButton label={t('tasks.newTask')} icon={Plus} onClick={createTask} />
        </div>
        <div className="flex gap-1">
          <select
            aria-label={tr('Task priority')}
            value={priority}
            onChange={(event) => setPriority(event.target.value as TaskPriority)}
            className="border-line bg-card text-caption text-fg-secondary h-6 flex-1 rounded-xs border px-1"
          >
            {TASK_PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
          <select
            aria-label={tr('Task category')}
            value={category}
            onChange={(event) => setCategory(event.target.value as TaskCategory)}
            className="border-line bg-card text-caption text-fg-secondary h-6 flex-1 rounded-xs border px-1"
          >
            {TASK_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
      </div>

      <TaskBatchBar />

      <div className="min-h-0 flex-1 overflow-auto p-2">
        {filtered.length === 0 ? (
          <div className="text-label text-fg-secondary flex flex-col items-center gap-2 py-6 text-center">
            <p>{tr('No tasks yet.')}</p>
            <button
              type="button"
              onClick={() => setBoardOpen(true)}
              className="h-control border-line-control bg-card text-label text-fg hover:bg-hover rounded-sm border px-2.5"
            >
              {tr('Open Kanban Board')}
            </button>
          </div>
        ) : (
          <TaskGroups tasks={filtered}>
            {(group) => (
              <ul className="flex flex-col gap-1.5">
                {group.map((task) => {
                  const proj = projects.find((p) => p.id === task.projectId)
                  return (
                    <li
                      key={task.id}
                      className="border-line bg-card flex flex-col gap-1.5 rounded-sm border p-2"
                    >
                      <div className="flex items-start justify-between gap-1">
                        <TaskSelect task={task} />
                        <p className="text-body text-fg min-w-0 flex-1 font-medium break-words">
                          {task.title}
                        </p>
                        <div className="flex shrink-0 items-center">
                          <button
                            type="button"
                            aria-label={tr('Implement {0} with AI', task.title)}
                            title={tr('Implement with AI')}
                            onClick={() => void choose(task.id)}
                            className="text-accent-purple hover:bg-accent-fill flex size-6 items-center justify-center rounded-sm"
                          >
                            <Sparkles aria-hidden="true" className="size-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label={tr('Edit task {0}', task.title)}
                            title={tr('Edit task')}
                            onClick={() => editTask(task.id)}
                            className="text-fg-muted hover:text-fg flex size-6 items-center justify-center rounded-sm"
                          >
                            <Pencil aria-hidden="true" className="size-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label={tr('Delete {0}', task.title)}
                            onClick={() => deleteTask(task.id)}
                            className="text-fg-muted hover:text-error flex size-6 items-center justify-center rounded-sm"
                          >
                            <Trash2 aria-hidden="true" className="size-3.5" />
                          </button>
                        </div>
                      </div>
                      <TaskThumbnails images={task.images} />
                      <div className="flex flex-wrap items-center gap-1">
                        {proj && (
                          <span className="bg-elevated text-caption text-accent-cyan rounded-xs px-1.5 py-0.5">
                            {proj.name}
                          </span>
                        )}
                        <span
                          className={cx(
                            'text-caption rounded-xs border px-1.5 py-0.5 capitalize',
                            PRIORITY_BADGE[task.priority],
                          )}
                        >
                          {task.priority}
                        </span>
                        <select
                          aria-label={tr('Status for {0}', task.title)}
                          value={task.status}
                          onChange={(event) =>
                            moveTask(task.id, event.target.value as TaskStatus)
                          }
                          className="border-line bg-input text-caption text-fg-secondary ml-auto h-5 rounded-xs border px-1"
                        >
                          {TASK_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      </div>
                      <TaskAiPanel taskId={task.id} />
                    </li>
                  )
                })}
              </ul>
            )}
          </TaskGroups>
        )}
      </div>
    </div>
  )
}
