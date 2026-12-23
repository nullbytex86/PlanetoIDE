import type { TaskAgent } from '@shared/tasks'
import { LoaderCircle, Square, X } from 'lucide-react'
import { useEffect } from 'react'
import { cx } from '../../components/ui/cx'
import { tr } from '../../i18n/tr'
import { useTaskAgentStore } from '../../state/taskAgentStore'

const AGENT_NAMES: Readonly<Record<TaskAgent, string>> = {
  claude: 'Claude Code',
  codex: 'OpenAI Codex',
}

/** Which agent carries out tasks. Shown only when there is a choice. */
export function TaskAgentSelect({ className }: { readonly className?: string }) {
  const agents = useTaskAgentStore((state) => state.agents)
  const agent = useTaskAgentStore((state) => state.agent)
  const setAgent = useTaskAgentStore((state) => state.setAgent)
  const detect = useTaskAgentStore((state) => state.detect)

  useEffect(() => {
    void detect()
  }, [detect])

  if (agents.length < 2) return null

  return (
    <select
      aria-label={tr('AI agent for tasks')}
      value={agent ?? ''}
      onChange={(event) => setAgent(event.target.value as TaskAgent)}
      className={cx(
        'border-line bg-card text-caption text-fg-secondary h-6 rounded-xs border px-1',
        className,
      )}
    >
      {agents.map((name) => (
        <option key={name} value={name}>
          {AGENT_NAMES[name]}
        </option>
      ))}
    </select>
  )
}

/** What the agent is doing with a task, or how it ended. */
export function TaskRunStatus({ taskId }: { readonly taskId: string }) {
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
