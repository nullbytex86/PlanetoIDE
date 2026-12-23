import type { ActivityStreamItem } from '@shared/types'
import { Check, CircleAlert, X, type LucideIcon } from 'lucide-react'
import { useId, useRef, type ReactNode, type Ref } from 'react'
import { cx } from '../../components/ui/cx'
import { useAiStore } from '../../state/aiStore'
import { KIND_ICONS, STATUS } from './activity'
import { tr } from '../../i18n/tr'

interface CardProps {
  readonly label: string
  readonly children: ReactNode
  readonly ref?: Ref<HTMLLIElement>
}

function Card({ label, children, ref }: CardProps) {
  return (
    <li
      ref={ref}
      // Focus target once the decision buttons of a card are gone.
      tabIndex={-1}
      aria-label={label}
      className="motion-card border-line bg-card text-label flex min-w-0 flex-col gap-1 rounded-md border p-2 break-words"
    >
      {children}
    </li>
  )
}

const ACTION_CLASS =
  'border-line bg-control text-label text-fg hover:bg-hover active:bg-pressed flex h-6 items-center gap-1 rounded-sm border px-2'

function DecisionButton({
  label,
  icon: Icon,
  onClick,
}: {
  readonly label: string
  readonly icon: LucideIcon
  readonly onClick: () => void
}) {
  return (
    <button
      type="button"
      aria-label={tr('{0} proposal (marks this card only)', label)}
      title={tr('Marks this card only. No files change.')}
      onClick={onClick}
      className={ACTION_CLASS}
    >
      <Icon aria-hidden="true" className="size-icon-sm" />
      {label}
    </button>
  )
}

function ItemCard({ item }: { readonly item: ActivityStreamItem }) {
  const decision = useAiStore((state) => state.decisions[item.id])
  const stopped = useAiStore((state) => state.stopped)
  const accept = useAiStore((state) => state.accept)
  const reject = useAiStore((state) => state.reject)
  const card = useRef<HTMLLIElement>(null)

  const KindIcon = KIND_ICONS[item.kind]
  const status = STATUS[item.status]
  const statusLabel = item.status === 'failed' && stopped ? tr('Stopped') : status.label
  const StatusIcon = status.icon
  const decidable = item.kind === 'edit' && item.status === 'done' && !decision

  const decide = (apply: (id: string) => void) => {
    card.current?.focus()
    apply(item.id)
  }

  return (
    <Card ref={card} label={`${item.title}, ${decision ? tr(decision) : statusLabel}`}>
      <div className="flex items-start gap-1.5">
        <KindIcon aria-hidden="true" className="size-icon-sm text-accent-purple mt-px shrink-0" />
        <span className="min-w-0 flex-1 font-semibold">{item.title}</span>
        <span className="text-caption text-fg-secondary flex shrink-0 items-center gap-1">
          <StatusIcon aria-hidden="true" className={cx('size-icon-sm', status.className)} />
          {decision ? tr(decision) : statusLabel}
        </span>
      </div>
      <p className="text-fg-secondary">
        {decision ? tr('Marked {0} on this card only. No files changed.', tr(decision)) : item.body}
      </p>
      {decidable && (
        <div className="flex flex-wrap gap-1">
          <DecisionButton label={tr('Accept')} icon={Check} onClick={() => decide(accept)} />
          <DecisionButton label={tr('Reject')} icon={X} onClick={() => decide(reject)} />
        </div>
      )}
    </Card>
  )
}

interface ThoughtStreamProps {
  /** Called when Retry removes itself, so that focus has somewhere to go. */
  readonly onRetry: () => void
}

export function ThoughtStream({ onRetry }: ThoughtStreamProps) {
  const items = useAiStore((state) => state.items)
  const decisions = useAiStore((state) => state.decisions)
  const reply = useAiStore((state) => state.reply)
  const running = useAiStore((state) => state.running)
  const stopped = useAiStore((state) => state.stopped)
  const error = useAiStore((state) => state.errorMessage)
  const retry = useAiStore((state) => state.retry)
  const headingId = useId()

  const done = items.filter((item) => item.status === 'done').length
  const awaiting = items.some(
    (item) => item.kind === 'edit' && item.status === 'done' && !decisions[item.id],
  )
  const summary = error
    ? tr('Response failed')
    : stopped
      ? tr('Response stopped')
      : running
        ? tr('Demo response running')
        : items.length === 0
          ? ''
          : awaiting
            ? tr('Demo response finished. A proposed change awaits your decision.')
            : tr('Demo response finished')

  return (
    <section aria-labelledby={headingId} className="flex min-w-0 flex-col gap-1.5">
      <div className="text-label flex items-center gap-2">
        <h3 id={headingId} className="min-w-0 flex-1 font-semibold">
          {tr('AI Co-Pilot Thought Stream')}
        </h3>
        {items.length > 0 && (
          <span className="text-caption text-fg-secondary shrink-0">
            {done}/{items.length} {tr('steps')}
          </span>
        )}
      </div>
      {items.length > 0 && (
        <progress
          aria-label={tr('Response progress')}
          value={done}
          max={items.length}
          className="bg-control [&::-webkit-progress-bar]:bg-control [&::-webkit-progress-value]:bg-accent-purple h-1 w-full appearance-none overflow-hidden rounded-full"
        />
      )}

      <p role="status" className="sr-only">
        {summary}
      </p>

      <ul aria-label={tr('Activity cards')} className="flex flex-col gap-1.5">
        {error && (
          <Card label={tr('Error')}>
            <div role="alert" className="flex items-start gap-1.5">
              <CircleAlert aria-hidden="true" className="size-icon-sm text-error mt-px shrink-0" />
              <p className="min-w-0">{error}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                onRetry()
                void retry()
              }}
              className={cx(ACTION_CLASS, 'self-start')}
            >
              {tr('Retry')}
            </button>
          </Card>
        )}
        {items.map((item) => (
          <ItemCard key={item.id} item={item} />
        ))}
        {reply && (
          <Card label={tr('Reply')}>
            <span className="font-semibold">{tr('Reply (Demo)')}</span>
            <p className="text-fg-secondary whitespace-pre-wrap">{reply}</p>
          </Card>
        )}
        {!error && !reply && items.length === 0 && (
          <li className="border-line bg-card text-label text-fg-secondary rounded-md border p-2">
            {running
              ? tr('Starting the response.')
              : stopped
                ? tr('Response stopped.')
                : tr('No activity yet. Send a prompt to see a labelled demo run.')}
          </li>
        )}
      </ul>
    </section>
  )
}
