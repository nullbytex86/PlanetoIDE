import {
  TASK_EFFORTS,
  TASK_MODELS,
  TASK_PARALLEL_LIMIT,
  type TaskAgent,
  type TaskEffort,
  type TaskItem,
} from '@shared/tasks'
import { CheckCircle2, LoaderCircle, RotateCcw, Send, Sparkles, Square, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { cx } from '../../components/ui/cx'
import { tr } from '../../i18n/tr'
import {
  choiceFor,
  selectedTasks,
  useTaskAgentStore,
  type TaskChoice,
} from '../../state/taskAgentStore'
import { useTasksStore } from '../../state/tasksStore'

const AGENT_NAMES: Readonly<Record<TaskAgent, string>> = {
  claude: 'Claude Code',
  codex: 'OpenAI Codex',
  gemini: 'Gemini (Antigravity)',
}

const MODEL_NAMES: Readonly<Record<string, string>> = {
  opus: 'Opus',
  sonnet: 'Sonnet',
  haiku: 'Haiku',
}

const EFFORT_NAMES: Readonly<Record<TaskEffort, string>> = {
  low: 'Effort: low',
  medium: 'Effort: medium',
  high: 'Effort: high',
  xhigh: 'Effort: xhigh',
  max: 'Effort: max',
}

const choiceName = ({ agent, model, effort }: TaskChoice): string => {
  const parts = [AGENT_NAMES[agent]]
  if (model) parts.push(MODEL_NAMES[model] ?? model)
  if (TASK_EFFORTS[agent].includes(effort)) parts.push(tr(EFFORT_NAMES[effort]))
  return parts.join(' · ')
}

const SELECT = 'border-line-control bg-input text-caption text-fg h-6 w-full rounded-xs border px-1'

const PRIMARY_BUTTON =
  'bg-accent-purple text-on-accent flex h-6 items-center gap-1 rounded-xs px-2 text-xs font-semibold disabled:opacity-50'

/** Which agent and model carry out one task, or the checked ones, and with how much effort. */
function TaskModelSelect({ taskId }: { readonly taskId?: string }) {
  const agents = useTaskAgentStore((state) => state.agents)
  const choice = useTaskAgentStore((state) => choiceFor(state, taskId))
  const pick = useTaskAgentStore((state) => state.pick)
  const detect = useTaskAgentStore((state) => state.detect)

  // Finds an agent installed since the last look.
  useEffect(() => {
    void detect()
  }, [detect])

  if (!choice) return null
  const efforts = TASK_EFFORTS[choice.agent]

  return (
    <>
      <select
        aria-label={tr('AI model for this task')}
        value={`${choice.agent}:${choice.model ?? ''}`}
        onChange={(event) => {
          const [name, picked] = event.target.value.split(':')
          pick({ agent: name as TaskAgent, model: picked || null }, taskId)
        }}
        className={SELECT}
      >
        {agents.map((name) => (
          <optgroup key={name} label={AGENT_NAMES[name]}>
            <option value={`${name}:`}>
              {AGENT_NAMES[name]} · {tr('default model')}
            </option>
            {TASK_MODELS[name].map((id) => (
              <option key={id} value={`${name}:${id}`}>
                {AGENT_NAMES[name]} · {MODEL_NAMES[id] ?? id}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      {efforts.length > 0 && (
        <select
          aria-label={tr('AI effort for this task')}
          value={choice.effort}
          onChange={(event) => pick({ effort: event.target.value as TaskEffort }, taskId)}
          className={SELECT}
        >
          {efforts.map((level) => (
            <option key={level} value={level}>
              {tr(EFFORT_NAMES[level])}
            </option>
          ))}
        </select>
      )}
    </>
  )
}

function SharedFolderWarning() {
  return (
    <p className="text-caption text-warning">
      {tr('Agents share one folder and can overwrite each other’s changes.')}
    </p>
  )
}

/** The checkbox that adds a To Do task to the ones carried out together. */
export function TaskSelect({ task }: { readonly task: TaskItem }) {
  const selected = useTaskAgentStore((state) => state.selected)
  const runs = useTaskAgentStore((state) => state.runs)
  const toggle = useTaskAgentStore((state) => state.toggleSelected)
  const tasks = useTasksStore((state) => state.tasks)

  const run = runs[task.id]
  if (task.status !== 'todo' || run?.state === 'starting' || run?.state === 'running') return null
  const checked = selected.includes(task.id)
  const full = !checked && selectedTasks(selected, tasks, runs).length >= TASK_PARALLEL_LIMIT

  return (
    <input
      type="checkbox"
      checked={checked}
      disabled={full}
      onChange={() => toggle(task.id)}
      aria-label={tr('Select {0}', task.title)}
      title={
        full
          ? tr('At most {0} tasks at once.', String(TASK_PARALLEL_LIMIT))
          : tr('Select to solve together')
      }
      className="accent-accent-purple mt-1 size-3.5 shrink-0"
    />
  )
}

/** Shown while tasks are checked: one button that starts AI on all of them. */
export function TaskBatchBar() {
  const selected = useTaskAgentStore((state) => state.selected)
  const runs = useTaskAgentStore((state) => state.runs)
  const hasAgent = useTaskAgentStore((state) => state.choice !== null)
  const detect = useTaskAgentStore((state) => state.detect)
  const clear = useTaskAgentStore((state) => state.clearSelected)
  const implement = useTaskAgentStore((state) => state.implementSelected)
  const tasks = useTasksStore((state) => state.tasks)

  const count = selectedTasks(selected, tasks, runs).length

  useEffect(() => {
    if (count > 0) void detect()
  }, [count, detect])

  if (count === 0) return null

  return (
    <div
      role="group"
      aria-label={tr('Selected tasks')}
      className="border-line bg-elevated flex shrink-0 flex-col gap-1.5 border-b p-2"
    >
      {hasAgent ? (
        <TaskModelSelect />
      ) : (
        <p className="text-caption text-fg-secondary">
          {tr(
            'Install Claude Code, OpenAI Codex or Antigravity CLI to solve several tasks at once.',
          )}
        </p>
      )}
      {count > 1 && <SharedFolderWarning />}
      <div className="flex justify-end gap-1">
        <button
          type="button"
          onClick={clear}
          className="text-fg-secondary hover:text-fg h-6 rounded-xs px-2 text-xs"
        >
          {tr('Clear selection')}
        </button>
        <button
          type="button"
          disabled={!hasAgent}
          onClick={() => void implement()}
          className={PRIMARY_BUTTON}
        >
          <Sparkles aria-hidden="true" className="size-3" />
          {tr('Solve selected ({0})', String(count))}
        </button>
      </div>
    </div>
  )
}

/** Shown after "Implement with AI": pick the model, then start. */
function TaskLauncher({ taskId }: { readonly taskId: string }) {
  const implement = useTaskAgentStore((state) => state.implement)
  const cancel = useTaskAgentStore((state) => state.cancelChoice)
  const hasAgent = useTaskAgentStore((state) => state.choice !== null)
  const busy = useTaskAgentStore((state) =>
    Object.values(state.runs).some((run) => run.state === 'starting' || run.state === 'running'),
  )

  return (
    <div className="bg-elevated flex flex-col gap-1.5 rounded-xs p-1.5">
      <TaskModelSelect taskId={taskId} />
      {!hasAgent && (
        <p className="text-caption text-fg-secondary">
          {tr('Install Claude Code, OpenAI Codex or Antigravity CLI to solve tasks with AI.')}
        </p>
      )}
      {busy && <SharedFolderWarning />}
      <div className="flex justify-end gap-1">
        <button
          type="button"
          onClick={cancel}
          className="text-fg-secondary hover:text-fg h-6 rounded-xs px-2 text-xs"
        >
          {tr('Cancel')}
        </button>
        <button
          type="button"
          disabled={!hasAgent}
          onClick={() => void implement(taskId)}
          className={PRIMARY_BUTTON}
        >
          <Sparkles aria-hidden="true" className="size-3" />
          {tr('Start')}
        </button>
      </div>
    </div>
  )
}

/** Approve what the agent did, or write what it should do next. */
function TaskReview({ taskId }: { readonly taskId: string }) {
  const status = useTasksStore((state) => state.tasks.find((task) => task.id === taskId)?.status)
  const moveTask = useTasksStore((state) => state.moveTask)
  const run = useTaskAgentStore((state) => state.runs[taskId])
  const hasAgent = useTaskAgentStore((state) => state.choice !== null)
  const detect = useTaskAgentStore((state) => state.detect)
  const implement = useTaskAgentStore((state) => state.implement)
  const dismiss = useTaskAgentStore((state) => state.dismiss)
  const [next, setNext] = useState('')

  // A task waiting for review also has this after a restart, when its run is forgotten.
  const visible =
    run?.state !== 'starting' &&
    run?.state !== 'running' &&
    (status === 'review' || run?.state === 'finished')

  useEffect(() => {
    if (visible) void detect()
  }, [visible, detect])

  if (!visible) return null

  const send = async () => {
    const text = next.trim()
    if (!text) return
    await implement(taskId, text)
    // Kept when the run did not start, so it does not have to be typed again.
    const state = useTaskAgentStore.getState().runs[taskId]?.state
    if (state === 'running' || state === 'finished') setNext('')
  }

  return (
    <div className="bg-elevated flex flex-col gap-1.5 rounded-xs p-1.5">
      {status !== 'completed' && (
        <button
          type="button"
          onClick={() => {
            moveTask(taskId, 'completed')
            dismiss(taskId)
          }}
          className="border-line-control bg-card text-success hover:bg-hover flex h-6 items-center justify-center gap-1 rounded-xs border px-2 text-xs font-semibold"
        >
          <CheckCircle2 aria-hidden="true" className="size-3.5" />
          {tr('Approve changes')}
        </button>
      )}
      {hasAgent && (
        <>
          <textarea
            rows={2}
            value={next}
            onChange={(event) => setNext(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return
              event.preventDefault()
              void send()
            }}
            maxLength={4000}
            placeholder={tr('What should AI do next?')}
            aria-label={tr('What should AI do next?')}
            className="border-line-control bg-input text-caption text-fg resize-y rounded-xs border px-1.5 py-1"
          />
          <TaskModelSelect taskId={taskId} />
          <button
            type="button"
            disabled={!next.trim()}
            onClick={() => void send()}
            className={cx(PRIMARY_BUTTON, 'self-end')}
          >
            <Send aria-hidden="true" className="size-3" />
            {tr('Send to AI')}
          </button>
        </>
      )}
    </div>
  )
}

/** Everything the AI shows on a task: the model picker, the progress and the review. */
export function TaskAiPanel({ taskId }: { readonly taskId: string }) {
  const choosing = useTaskAgentStore((state) => state.choosing === taskId)

  return (
    <>
      {choosing && <TaskLauncher taskId={taskId} />}
      <TaskRunStatus taskId={taskId} />
      {!choosing && <TaskReview taskId={taskId} />}
    </>
  )
}

/** What the agent is doing with a task, or how it ended. */
function TaskRunStatus({ taskId }: { readonly taskId: string }) {
  const run = useTaskAgentStore((state) => state.runs[taskId])
  const stop = useTaskAgentStore((state) => state.stop)
  const dismiss = useTaskAgentStore((state) => state.dismiss)
  const implement = useTaskAgentStore((state) => state.implement)

  if (!run) return null
  const working = run.state === 'starting' || run.state === 'running'
  const heading = working
    ? tr('AI is working…')
    : run.state === 'finished'
      ? tr('Done by AI, check the changes')
      : tr('AI did not finish')

  return (
    <div role="status" className="bg-elevated text-caption flex flex-col gap-0.5 rounded-xs p-1.5">
      <div className="flex items-center gap-1">
        {working && (
          <LoaderCircle
            aria-hidden="true"
            className="text-accent-purple size-3 shrink-0 animate-spin"
          />
        )}
        <span
          className={cx(
            'min-w-0 flex-1 font-medium',
            run.state === 'failed' ? 'text-error' : 'text-fg',
          )}
        >
          {heading}
        </span>
        <button
          type="button"
          aria-label={working ? tr('Stop AI') : tr('Hide AI result')}
          title={working ? tr('Stop AI') : tr('Hide AI result')}
          onClick={() => (working ? stop(taskId) : dismiss(taskId))}
          className="text-fg-muted hover:text-error flex size-5 shrink-0 items-center justify-center rounded-sm"
        >
          {working ? (
            <Square aria-hidden="true" className="size-3" />
          ) : (
            <X aria-hidden="true" className="size-3" />
          )}
        </button>
      </div>
      <p className="text-fg-muted">{choiceName(run.choice)}</p>
      {run.line && (
        <p
          className={cx('text-fg-secondary break-words', working ? 'line-clamp-3' : 'line-clamp-4')}
        >
          {run.line}
        </p>
      )}
      {!working && (
        <button
          type="button"
          onClick={() => void implement(taskId, run.followUp)}
          className="border-line-control bg-card text-fg hover:bg-hover flex h-6 items-center gap-1 self-start rounded-xs border px-2 text-xs"
        >
          <RotateCcw aria-hidden="true" className="size-3" />
          {tr('Run again')}
        </button>
      )}
    </div>
  )
}
