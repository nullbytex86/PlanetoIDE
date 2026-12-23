import {
  TASK_CATEGORIES,
  TASK_PRIORITIES,
  TASK_STATUSES,
  type TaskCategory,
  type TaskImage,
  type TaskItem,
  type TaskPriority,
  type TaskProject,
  type TaskStatus,
} from '@shared/tasks'
import {
  CheckCircle2,
  Columns3,
  FolderPlus,
  LayoutGrid,
  List,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { cx } from '../../components/ui/cx'
import { IconButton } from '../../components/ui/IconButton'
import { Modal } from '../../components/ui/Modal'
import { useT } from '../../i18n'
import { useTaskAgentStore } from '../../state/taskAgentStore'
import { useTasksStore } from '../../state/tasksStore'
import { tr } from '../../i18n/tr'
import { TaskAiPanel } from './TaskAgent'
import { STATUS_LABELS, TaskGroups } from './TaskGroups'
import { TaskImagesField, TaskThumbnails } from './TaskImages'
import { useTaskImageInput } from './useTaskImageInput'

const PRIORITY_STYLE: Readonly<Record<TaskPriority, string>> = {
  low: 'text-fg-secondary bg-elevated',
  medium: 'text-accent-blue bg-elevated',
  high: 'text-warning bg-elevated',
  critical: 'text-error bg-elevated',
}

function TaskCard({
  task,
  projectName,
  onDragStart,
  onCloseBoard,
}: {
  readonly task: TaskItem
  readonly projectName?: string
  readonly onDragStart?: (id: string) => void
  readonly onCloseBoard: () => void
}) {
  const moveTask = useTasksStore((state) => state.moveTask)
  const deleteTask = useTasksStore((state) => state.deleteTask)
  const editTask = useTasksStore((state) => state.editTask)
  const choose = useTaskAgentStore((state) => state.choose)

  const doneCount = task.subtasks.filter((s) => s.done).length

  return (
    <article
      draggable={onDragStart !== undefined}
      onDragStart={() => onDragStart?.(task.id)}
      className="border-line bg-card hover:border-line-strong flex cursor-grab flex-col gap-2 rounded-md border p-3 active:cursor-grabbing"
    >
      <div className="flex items-start justify-between gap-2">
        <h4 className="text-body text-fg font-semibold">{task.title}</h4>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            aria-label={tr('Edit task {0}', task.title)}
            title={tr('Edit task')}
            onClick={() => editTask(task.id)}
            className="text-fg-muted hover:text-fg rounded-sm p-0.5"
          >
            <Pencil aria-hidden="true" className="size-3.5" />
          </button>
          <button
            type="button"
            aria-label={tr('Delete task {0}', task.title)}
            onClick={() => deleteTask(task.id)}
            className="text-fg-muted hover:text-error rounded-sm p-0.5"
          >
            <Trash2 aria-hidden="true" className="size-3.5" />
          </button>
        </div>
      </div>
      {task.description && (
        <p className="text-label text-fg-secondary line-clamp-2">{task.description}</p>
      )}
      <TaskThumbnails images={task.images} />
      <div className="flex flex-wrap items-center gap-1">
        {projectName && (
          <span className="bg-elevated text-caption text-accent-cyan rounded-xs px-1.5 py-0.5 font-medium">
            {projectName}
          </span>
        )}
        <span
          className={cx(
            'text-caption rounded-xs px-1.5 py-0.5 capitalize',
            PRIORITY_STYLE[task.priority],
          )}
        >
          {task.priority}
        </span>
        <span className="border-line text-caption text-fg-secondary rounded-xs border px-1.5 py-0.5 capitalize">
          {task.category}
        </span>
        {task.subtasks.length > 0 && (
          <span className="text-caption text-fg-muted ml-auto">
            {doneCount}/{task.subtasks.length}
          </span>
        )}
      </div>
      <div className="border-line flex flex-wrap items-center gap-1 border-t pt-2">
        <button
          type="button"
          onClick={() => {
            // The chat is behind the board; an agent run is followed on the card itself.
            void choose(task.id).then((where) => {
              if (where === 'chat') onCloseBoard()
            })
          }}
          className="bg-accent-fill text-accent-purple-soft hover:bg-hover flex h-6 items-center gap-1 rounded-xs px-2 text-xs font-medium"
        >
          <Sparkles aria-hidden="true" className="size-3" />
          {tr('Implement with AI')}
        </button>
        {task.status !== 'completed' && (
          <button
            type="button"
            onClick={() => moveTask(task.id, 'completed')}
            className="text-fg-secondary hover:text-success ml-auto flex h-6 items-center gap-1 rounded-xs px-1.5 text-xs"
          >
            <CheckCircle2 aria-hidden="true" className="size-3.5" />
            {tr('Done')}
          </button>
        )}
      </div>
      <TaskAiPanel taskId={task.id} />
    </article>
  )
}

function TaskEditor({
  task,
  projects,
}: {
  readonly task: TaskItem
  readonly projects: readonly TaskProject[]
}) {
  const updateTask = useTasksStore((state) => state.updateTask)
  const editTask = useTasksStore((state) => state.editTask)

  // The task as it was when the form opened. An agent can move it while the form is open.
  const [initial] = useState(task)
  const [title, setTitle] = useState(task.title)
  const [description, setDescription] = useState(task.description)
  const [priority, setPriority] = useState(task.priority)
  const [category, setCategory] = useState(task.category)
  const [status, setStatus] = useState(task.status)
  const [projectId, setProjectId] = useState(task.projectId)
  const [images, setImages] = useState<readonly TaskImage[]>(task.images ?? [])
  const imageInput = useTaskImageInput(images, setImages, initial.images)

  const save = () => {
    const name = title.trim()
    if (!name || imageInput.busy) return
    const before = initial.images ?? []
    const imagesChanged =
      images.length !== before.length || images.some((image, index) => image !== before[index])
    const text = description.trim()
    // Only what the user changed, so nothing newer gets overwritten.
    updateTask(task.id, {
      ...(name !== initial.title ? { title: name } : {}),
      ...(text !== initial.description ? { description: text } : {}),
      ...(priority !== initial.priority ? { priority } : {}),
      ...(category !== initial.category ? { category } : {}),
      ...(status !== initial.status ? { status } : {}),
      ...(projectId !== initial.projectId ? { projectId } : {}),
      ...(imagesChanged ? { images } : {}),
    })
    editTask(null)
  }

  return (
    <form
      aria-label={tr('Edit task {0}', initial.title)}
      {...imageInput.targetProps}
      onSubmit={(event) => {
        event.preventDefault()
        save()
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return
        // Closes the form only, not the whole board.
        event.preventDefault()
        event.stopPropagation()
        editTask(null)
      }}
      className="border-line bg-sidebar grid shrink-0 grid-cols-1 gap-2 border-b p-3 sm:grid-cols-4"
    >
      <input
        type="text"
        autoFocus
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        aria-label={tr('Task title')}
        className="h-control border-line-control bg-input text-body text-fg rounded-sm border px-2 sm:col-span-4"
      />
      <textarea
        rows={4}
        value={description}
        onChange={(event) => setDescription(event.target.value)}
        placeholder={tr('Short description...')}
        aria-label={tr('Task description')}
        className="border-line-control bg-input text-label text-fg resize-y rounded-sm border px-2 py-1.5 sm:col-span-4"
      />
      <select
        aria-label={tr('Task priority')}
        value={priority}
        onChange={(event) => setPriority(event.target.value as TaskPriority)}
        className="h-control border-line-control bg-input text-label text-fg rounded-sm border px-2"
      >
        {TASK_PRIORITIES.map((p) => (
          <option key={p} value={p}>
            {tr('Priority:')} {p}
          </option>
        ))}
      </select>
      <select
        aria-label={tr('Task category')}
        value={category}
        onChange={(event) => setCategory(event.target.value as TaskCategory)}
        className="h-control border-line-control bg-input text-label text-fg rounded-sm border px-2"
      >
        {TASK_CATEGORIES.map((c) => (
          <option key={c} value={c}>
            {tr('Category:')} {c}
          </option>
        ))}
      </select>
      <select
        aria-label={tr('Task column')}
        value={status}
        onChange={(event) => setStatus(event.target.value as TaskStatus)}
        className="h-control border-line-control bg-input text-label text-fg rounded-sm border px-2"
      >
        {TASK_STATUSES.map((s) => (
          <option key={s} value={s}>
            {tr('Column:')} {STATUS_LABELS[s]}
          </option>
        ))}
      </select>
      <select
        aria-label={tr('Task project')}
        value={projectId ?? ''}
        onChange={(event) => setProjectId(event.target.value || null)}
        className="h-control border-line-control bg-input text-label text-fg rounded-sm border px-2"
      >
        <option value="">{tr('No project')}</option>
        {projects
          .filter((p) => !p.archived || p.id === initial.projectId)
          .map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
      </select>
      <TaskImagesField images={images} input={imageInput} />
      <div className="flex justify-end gap-2 sm:col-span-4">
        <button
          type="button"
          onClick={() => editTask(null)}
          className="h-control border-line-control bg-card text-label text-fg hover:bg-hover rounded-sm border px-3"
        >
          {tr('Cancel')}
        </button>
        <button
          type="submit"
          disabled={!title.trim() || imageInput.busy}
          className="h-control bg-accent-purple text-on-accent rounded-sm px-3 text-xs font-semibold disabled:opacity-50"
        >
          {tr('Save changes')}
        </button>
      </div>
    </form>
  )
}

export function TasksBoardModal() {
  const t = useT()
  const open = useTasksStore((state) => state.boardOpen)
  const setBoardOpen = useTasksStore((state) => state.setBoardOpen)
  const projects = useTasksStore((state) => state.projects)
  const tasks = useTasksStore((state) => state.tasks)
  const selectedProjectId = useTasksStore((state) => state.selectedProjectId)
  const setSelectedProject = useTasksStore((state) => state.setSelectedProject)
  const load = useTasksStore((state) => state.load)
  const addProject = useTasksStore((state) => state.addProject)
  const addTask = useTasksStore((state) => state.addTask)
  const moveTask = useTasksStore((state) => state.moveTask)
  const choose = useTaskAgentStore((state) => state.choose)
  const editTask = useTasksStore((state) => state.editTask)
  const editingTask = useTasksStore((state) =>
    state.tasks.find((task) => task.id === state.editingTaskId),
  )

  const [view, setView] = useState<'board' | 'grid' | 'list'>('board')
  const [query, setQuery] = useState('')
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [newProjName, setNewProjName] = useState('')
  const [showNewTask, setShowNewTask] = useState(false)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [priority, setPriority] = useState<TaskPriority>('medium')
  const [category, setCategory] = useState<TaskCategory>('feature')
  const [status, setStatus] = useState<TaskStatus>('todo')
  const [images, setImages] = useState<readonly TaskImage[]>([])
  const imageInput = useTaskImageInput(images, setImages)

  useEffect(() => {
    if (open) void load()
  }, [open, load])

  if (!open) return null

  const activeProjects = projects.filter((p) => !p.archived)
  const q = query.trim().toLowerCase()
  const visibleTasks = tasks.filter((task) => {
    if (selectedProjectId !== 'all' && task.projectId !== selectedProjectId) return false
    if (!q) return true
    return (
      task.title.toLowerCase().includes(q) ||
      task.description.toLowerCase().includes(q) ||
      task.category.toLowerCase().includes(q)
    )
  })

  const projectNameOf = (id: string | null) => projects.find((p) => p.id === id)?.name

  const submitTask = () => {
    if (!title.trim() || imageInput.busy) return
    addTask({
      title,
      description,
      projectId: selectedProjectId === 'all' ? null : selectedProjectId,
      priority,
      category,
      status,
      images,
    })
    setTitle('')
    setDescription('')
    setImages([])
    setShowNewTask(false)
  }

  return (
    <Modal
      label={t('tasks.title')}
      onClose={() => setBoardOpen(false)}
      className="m-auto h-[min(46rem,90vh)] w-[min(74rem,calc(100vw-2rem))]"
    >
      <div className="flex h-full flex-col">
        <header className="border-line flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5">
          <div className="flex items-center gap-2">
            <h2 className="text-heading font-semibold">{t('tasks.title')}</h2>
            <select
              aria-label={tr('Board project filter')}
              value={selectedProjectId}
              onChange={(event) => setSelectedProject(event.target.value)}
              className="h-control border-line-control bg-input text-label text-fg rounded-sm border px-2 outline-none"
            >
              <option value="all">{t('tasks.allProjects')}</option>
              {activeProjects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <div className="flex items-center gap-1">
              <input
                type="text"
                value={newProjName}
                onChange={(event) => setNewProjName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && newProjName.trim()) {
                    const p = addProject(newProjName)
                    setSelectedProject(p.id)
                    setNewProjName('')
                  }
                }}
                placeholder={tr('New project...')}
                aria-label={tr('Create task project')}
                className="h-control border-line-control bg-input text-label text-fg w-36 rounded-sm border px-2 outline-none"
              />
              <IconButton
                label={tr('Add project')}
                icon={FolderPlus}
                onClick={() => {
                  if (!newProjName.trim()) return
                  const p = addProject(newProjName)
                  setSelectedProject(p.id)
                  setNewProjName('')
                }}
              />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <Search
                aria-hidden="true"
                className="size-icon-sm text-fg-muted pointer-events-none absolute top-1/2 left-2 -translate-y-1/2"
              />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={tr('Search tasks...')}
                aria-label={tr('Search tasks')}
                className="h-control border-line-control bg-input text-label text-fg w-44 rounded-sm border pr-2 pl-7 outline-none"
              />
            </div>
            <div
              role="group"
              aria-label={tr('Task view mode')}
              className="border-line flex rounded-sm border p-0.5"
            >
              {(
                [
                  ['board', t('tasks.board'), Columns3],
                  ['grid', t('tasks.grid'), LayoutGrid],
                  ['list', t('tasks.list'), List],
                ] as const
              ).map(([id, label, Icon]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={view === id}
                  onClick={() => setView(id)}
                  className={cx(
                    'text-label flex h-6 items-center gap-1 rounded-xs px-2 outline-none',
                    view === id
                      ? 'bg-selected text-fg font-medium'
                      : 'text-fg-secondary hover:text-fg',
                  )}
                >
                  <Icon aria-hidden="true" className="size-3.5" />
                  {label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                // One form at a time: from the edit form this switches to the new task one.
                setShowNewTask((v) => editingTask !== undefined || !v)
                editTask(null)
              }}
              className="h-control bg-accent-purple text-on-accent flex items-center gap-1 rounded-sm px-2.5 text-xs font-semibold"
            >
              <Plus aria-hidden="true" className="size-3.5" />
              {t('tasks.newTask')}
            </button>
            <IconButton
              label={tr('Close tasks board')}
              icon={X}
              onClick={() => setBoardOpen(false)}
            />
          </div>
        </header>

        {editingTask && (
          <TaskEditor key={editingTask.id} task={editingTask} projects={projects} />
        )}

        {showNewTask && !editingTask && (
          <div
            {...imageInput.targetProps}
            className="border-line bg-sidebar grid shrink-0 grid-cols-1 gap-2 border-b p-3 sm:grid-cols-4"
          >
            <input
              type="text"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder={tr('Task title...')}
              aria-label={tr('Task title')}
              className="h-control border-line-control bg-input text-body text-fg rounded-sm border px-2 sm:col-span-2"
            />
            <select
              value={priority}
              onChange={(event) => setPriority(event.target.value as TaskPriority)}
              className="h-control border-line-control bg-input text-label text-fg rounded-sm border px-2"
            >
              {TASK_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {tr('Priority:')} {p}
                </option>
              ))}
            </select>
            <select
              value={category}
              onChange={(event) => setCategory(event.target.value as TaskCategory)}
              className="h-control border-line-control bg-input text-label text-fg rounded-sm border px-2"
            >
              {TASK_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {tr('Category:')} {c}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder={tr('Short description...')}
              aria-label={tr('Task description')}
              className="h-control border-line-control bg-input text-label text-fg rounded-sm border px-2 sm:col-span-2"
            />
            <select
              value={status}
              onChange={(event) => setStatus(event.target.value as TaskStatus)}
              className="h-control border-line-control bg-input text-label text-fg rounded-sm border px-2"
            >
              {TASK_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {tr('Column:')} {STATUS_LABELS[s]}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={submitTask}
              disabled={imageInput.busy}
              className="h-control bg-accent-purple text-on-accent rounded-sm px-3 text-xs font-semibold disabled:opacity-50"
            >
              {tr('Create Task')}
            </button>
            <TaskImagesField images={images} input={imageInput} />
          </div>
        )}

        <div className="bg-canvas min-h-0 flex-1 overflow-auto p-4">
          {view === 'board' && (
            <div className="grid min-h-full grid-cols-5 gap-3">
              {TASK_STATUSES.map((col) => {
                const colTasks = visibleTasks.filter((task) => task.status === col)
                return (
                  <section
                    key={col}
                    aria-label={STATUS_LABELS[col]}
                    onDragOver={(event) => event.preventDefault()}
                    onDrop={() => {
                      if (draggingId) {
                        moveTask(draggingId, col)
                        setDraggingId(null)
                      }
                    }}
                    className="border-line bg-sidebar flex min-w-48 flex-col gap-2 rounded-md border p-2.5"
                  >
                    <header className="flex items-center justify-between">
                      <h3 className="text-label text-fg font-semibold">{STATUS_LABELS[col]}</h3>
                      <span className="text-caption text-fg-muted tabular-nums">
                        {colTasks.length}
                      </span>
                    </header>
                    <div className="flex flex-1 flex-col gap-2">
                      {colTasks.map((task) => (
                        <TaskCard
                          key={task.id}
                          task={task}
                          projectName={projectNameOf(task.projectId)}
                          onDragStart={setDraggingId}
                          onCloseBoard={() => setBoardOpen(false)}
                        />
                      ))}
                    </div>
                  </section>
                )
              })}
            </div>
          )}

          {view === 'grid' && (
            <TaskGroups tasks={visibleTasks}>
              {(group) => (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {group.map((task) => (
                    <TaskCard
                      key={task.id}
                      task={task}
                      projectName={projectNameOf(task.projectId)}
                      onCloseBoard={() => setBoardOpen(false)}
                    />
                  ))}
                </div>
              )}
            </TaskGroups>
          )}

          {view === 'list' && (
            <TaskGroups tasks={visibleTasks}>
              {(group) => (
                <div className="flex flex-col gap-1.5">
                  {group.map((task) => (
                    <div
                      key={task.id}
                      className="border-line bg-card flex flex-wrap items-center gap-3 rounded-sm border px-3 py-2"
                    >
                      <span className="text-body text-fg min-w-0 flex-1 truncate font-medium">
                        {task.title}
                      </span>
                      {projectNameOf(task.projectId) && (
                        <span className="bg-elevated text-caption text-accent-cyan rounded-xs px-1.5 py-0.5">
                          {projectNameOf(task.projectId)}
                        </span>
                      )}
                      <span className="text-caption text-fg-secondary capitalize">
                        {task.priority}
                      </span>
                      <button
                        type="button"
                        aria-label={tr('Edit task {0}', task.title)}
                        title={tr('Edit task')}
                        onClick={() => editTask(task.id)}
                        className="text-fg-muted hover:text-fg hover:bg-hover flex size-6 items-center justify-center rounded-sm"
                      >
                        <Pencil aria-hidden="true" className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={tr('Implement {0} with AI', task.title)}
                        title={tr('Implement with AI')}
                        onClick={() => {
                          void choose(task.id).then((where) => {
                            if (where === 'chat') setBoardOpen(false)
                          })
                        }}
                        className="text-accent-purple hover:bg-accent-fill flex size-6 items-center justify-center rounded-sm"
                      >
                        <Sparkles aria-hidden="true" className="size-3.5" />
                      </button>
                      <div className="basis-full empty:hidden">
                        <TaskThumbnails images={task.images} />
                      </div>
                      <div className="basis-full empty:hidden">
                        <TaskAiPanel taskId={task.id} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </TaskGroups>
          )}
        </div>
      </div>
    </Modal>
  )
}
