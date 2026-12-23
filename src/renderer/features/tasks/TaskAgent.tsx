import { TASK_EFFORTS, TASK_MODELS, type TaskAgent, type TaskEffort } from '@shared/tasks'
import { CheckCircle2, LoaderCircle, Send, Sparkles, Square, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { cx } from '../../components/ui/cx'
import { tr } from '../../i18n/tr'
import { useTaskAgentStore } from '../../state/taskAgentStore'
import { useTasksStore } from '../../state/tasksStore'

const AGENT_NAMES: Readonly<Record<TaskAgent, string>> = {
  claude: 'Claude Code',
  codex: 'OpenAI Codex',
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
  xhigh: 'Effort: very high',
  max: 'Effort: maximum',
}

const SELECT = 'border-line-control bg-input text-caption text-fg h-6 w-full rounded-xs border px-1'

/** Which agent and model carry out tasks, and with how much effort. */
function TaskModelSelect() {
  const agents = useTaskAgentStore((state) => state.agents)
  const agent = useTaskAgentStore((state) => state.agent)
  const model = useTaskAgentStore((state) => state.model)
  const setAgent = useTaskAgentStore((state) => state.setAgent)
  const effort = useTaskAgentStore((state) => state.effort)
  const setEffort = useTaskAgentStore((state) => state.setEffort)
  const detect = useTaskAgentStore((state) => state.detect)

  // Finds an agent installed since the last look.
  useEffect(() => {
    void detect()
  }, [detect])

  return (
    <>
      <select
        aria-label={tr('AI model for this task')}
        value={`${agent ?? ''}:${model ?? ''}`}
        onChange={(event) => {
          const [name, picked] = event.target.value.split(':')
          setAgent(name as TaskAgent, picked || null)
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
      <select
        aria-label={tr('AI effort for this task')}
        value={effort}
        onChange={(event) => setEffort(event.target.value as TaskEffort)}
        className={SELECT}
      >
        {TASK_EFFORTS[agent ?? 'claude'].map((level) => (
          <option key={level} value={level}>
            {tr(EFFORT_NAMES[level])}
          </option>
        ))}
      </select>
    </>
  )
}

const PRIMARY_BUTTON =
  'bg-accent-purple text-on-accent flex h-6 items-center gap-1 rounded-xs px-2 text-xs font-semibold disabled:opacity-50'

/** Shown after "Implement with AI": pick the model, then start. */
function TaskLauncher({ taskId }: { readonly taskId: string }) {
  const implement = useTaskAgentStore((state) => state.implement)
  const cancel = useTaskAgentStore((state) => state.cancelChoice)

  return (
    <div className="bg-elevated flex flex-col gap-1.5 rounded-xs p-1.5">
      <TaskModelSelect />
      <div className="flex justify-end gap-1">
        <button
          type="button"
          onClick={cancel}
          className="text-fg-secondary hover:text-fg h-6 rounded-xs px-2 text-xs"
        >
          {tr('Cancel')}
        </button>
        <button type="button" onClick={() => void implement(taskId)} className={PRIMARY_BUTTON}>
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
  const agent = useTaskAgentStore((state) => state.agent)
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
      {agent !== null && (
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
          <TaskModelSelect />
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
      {run.line && (
        <p
          className={cx('text-fg-secondary break-words', working ? 'line-clamp-1' : 'line-clamp-4')}
        >
          {run.line}
        </p>
      )}
    </div>
  )
}
