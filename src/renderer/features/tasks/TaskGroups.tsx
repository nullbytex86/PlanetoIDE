import { TASK_STATUSES, type TaskItem, type TaskStatus } from '@shared/tasks'
import type { ReactNode } from 'react'
import { tr } from '../../i18n/tr'

export const STATUS_LABELS: Readonly<Record<TaskStatus, string>> = {
  ideas: tr('Ideas'),
  todo: tr('To Do'),
  'in-progress': tr('In Progress'),
  review: tr('Review'),
  completed: tr('Completed'),
}

/** One titled section per status that has tasks, in board order, so finished ones stay apart. */
export function TaskGroups({
  tasks,
  children,
}: {
  readonly tasks: readonly TaskItem[]
  /** Lays out the tasks of one section. */
  readonly children: (tasks: readonly TaskItem[]) => ReactNode
}) {
  return (
    <div className="flex flex-col gap-4">
      {TASK_STATUSES.map((status) => {
        const group = tasks.filter((task) => task.status === status)
        if (group.length === 0) return null
        return (
          <section
            key={status}
            aria-label={STATUS_LABELS[status]}
            className="flex flex-col gap-1.5"
          >
            <header className="border-line flex items-center justify-between border-b pb-1">
              <h3 className="text-label text-fg font-semibold">{STATUS_LABELS[status]}</h3>
              <span className="text-caption text-fg-muted tabular-nums">{group.length}</span>
            </header>
            {children(group)}
          </section>
        )
      })}
    </div>
  )
}
