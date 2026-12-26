// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { useTasksStore } from '../../../src/renderer/state/tasksStore'

describe('tasksStore (Planeto Tasks)', () => {
  beforeEach(() => {
    localStorage.clear()
    useTasksStore.setState({ loaded: true, projects: [], tasks: [], selectedProjectId: 'all' })
  })

  it('creates projects, adds tasks, moves them across Kanban columns, and persists', () => {
    const store = useTasksStore.getState()
    const proj = store.addProject('PlanetoIDE')
    const task = store.addTask({
      title: 'Add language selector',
      projectId: proj.id,
      priority: 'high',
      category: 'design',
    })

    expect(useTasksStore.getState().projects).toHaveLength(1)
    expect(useTasksStore.getState().tasks).toHaveLength(1)
    expect(task.status).toBe('todo')

    store.moveTask(task.id, 'in-progress')
    expect(useTasksStore.getState().tasks[0]?.status).toBe('in-progress')

    store.addSubtask(task.id, 'Wire i18n')
    const sub = useTasksStore.getState().tasks[0]?.subtasks[0]
    expect(sub?.done).toBe(false)
    if (sub) store.toggleSubtask(task.id, sub.id)
    expect(useTasksStore.getState().tasks[0]?.subtasks[0]?.done).toBe(true)

    const saved = localStorage.getItem('planeto.tasks')
    expect(saved).toContain('Add language selector')
    expect(saved).toContain('in-progress')
  })

  it('keeps the photos of a task and persists them', () => {
    const store = useTasksStore.getState()
    const photo = { id: 'img-1', name: 'bug.png', dataUrl: 'data:image/webp;base64,AAAA' }

    const task = store.addTask({ title: 'Broken layout', images: [photo] })
    expect(useTasksStore.getState().tasks[0]?.images).toEqual([photo])
    expect(localStorage.getItem('planeto.tasks')).toContain(photo.dataUrl)

    store.updateTask(task.id, { images: [] })
    expect(localStorage.getItem('planeto.tasks')).not.toContain(photo.dataUrl)
  })

  it('opens a task for editing, persists the changes and forgets it when the board closes', () => {
    const store = useTasksStore.getState()
    const task = store.addTask({ title: 'Old title' })

    store.editTask(task.id)
    expect(useTasksStore.getState()).toMatchObject({ boardOpen: true, editingTaskId: task.id })

    store.updateTask(task.id, { title: 'New title', description: 'First line\nSecond line' })
    expect(useTasksStore.getState().tasks[0]).toMatchObject({ title: 'New title', status: 'todo' })
    expect(localStorage.getItem('planeto.tasks')).toContain('New title')

    store.setBoardOpen(false)
    expect(useTasksStore.getState().editingTaskId).toBeNull()
  })
})
