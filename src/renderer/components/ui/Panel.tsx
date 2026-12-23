import type { LucideIcon } from 'lucide-react'
import type { CSSProperties, ReactNode } from 'react'
import { cx } from './cx'

interface PanelProps {
  readonly id: string
  readonly title: string
  readonly icon: LucideIcon
  readonly actions?: ReactNode
  readonly className?: string
  readonly style?: CSSProperties
  readonly children: ReactNode
}

export function Panel({ id, title, icon: Icon, actions, className, style, children }: PanelProps) {
  const titleId = `${id}-title`
  return (
    <section
      id={id}
      aria-labelledby={titleId}
      style={style}
      className={cx(
        'border-line shadow-panel bg-editor flex min-h-0 min-w-0 flex-col overflow-hidden rounded-lg border',
        className,
      )}
    >
      <header className="h-panel-header bg-gradient-panel-header border-line flex shrink-0 items-center gap-2 border-b pr-1 pl-3">
        <Icon aria-hidden="true" className="size-icon-sm shrink-0" strokeWidth={1.75} />
        <h2 id={titleId} className="text-body min-w-0 flex-1 truncate font-semibold">
          {title}
        </h2>
        {actions}
      </header>
      <div className="min-h-0 flex-1">{children}</div>
    </section>
  )
}
