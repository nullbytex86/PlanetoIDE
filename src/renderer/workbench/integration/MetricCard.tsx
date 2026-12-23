import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { cx } from '../../components/ui/cx'

interface MetricCardProps {
  readonly icon: LucideIcon
  readonly iconClass: string
  readonly label: string
  /** Demo or Preview marker next to the label. */
  readonly badge?: ReactNode
  readonly value: ReactNode
  readonly detail?: string
  /** Decorative mirror of the value on the right. */
  readonly status?: ReactNode
  readonly title?: string
  /** Makes the whole card a button. */
  readonly onClick?: () => void
}

const CARD =
  'border-line bg-card-warm shadow-card min-h-metric-card flex w-full items-center gap-2 rounded-md border px-2.5 py-1.5 text-left short:min-h-0 short:py-0.5'

export function MetricCard(props: MetricCardProps) {
  const { icon: Icon, iconClass, label, badge, value, detail, status, title, onClick } = props
  const content = (
    <>
      <Icon
        aria-hidden="true"
        className={cx('size-icon-md shrink-0', iconClass)}
        strokeWidth={1.75}
      />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-label text-fg-secondary flex items-center gap-1.5">
          <span className="truncate">{label}</span>
          {badge}
        </span>
        <span className="text-body text-fg truncate font-semibold">{value}</span>
        {detail !== undefined && (
          // Short windows drop the line visually; it stays readable by assistive technology.
          <span className="text-caption text-fg-secondary short:sr-only break-words">{detail}</span>
        )}
      </span>
      {status}
    </>
  )

  if (!onClick) {
    return (
      <div title={title} className={CARD}>
        {content}
      </div>
    )
  }
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      className={cx(CARD, 'hover:bg-hover active:bg-pressed')}
    >
      {content}
    </button>
  )
}
