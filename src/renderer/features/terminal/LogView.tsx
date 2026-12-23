import type { LogEntry, LogLevel } from '@shared/types'
import type { ReactNode } from 'react'
import { Badge } from '../../components/ui/Badge'
import { cx } from '../../components/ui/cx'
import { tr } from '../../i18n/tr'

/** The level is always written out, so it never depends on colour alone. */
const LEVELS: Readonly<Record<LogLevel, { readonly label: string; readonly className: string }>> = {
  info: { label: 'info', className: 'text-info' },
  success: { label: 'success', className: 'text-success' },
  warning: { label: 'warning', className: 'text-warning' },
  error: { label: 'error', className: 'text-error' },
  tip: { label: 'tip', className: 'text-accent-yellow' },
}

interface LogViewProps {
  readonly title: string
  readonly entries: readonly LogEntry[]
  /** Shown under the header, e.g. what the entries belong to. */
  readonly children?: ReactNode
}

export function LogView({ title, entries, children }: LogViewProps) {
  return (
    <div
      role="region"
      aria-label={tr('{0} (demo)', title)}
      tabIndex={0}
      className="text-body focus-visible:shadow-focus-inset h-full min-h-0 overflow-auto px-3 py-2 font-mono outline-none"
    >
      <p className="text-label text-fg-muted mb-1 flex items-center gap-2">
        {title}
        <Badge kind="Demo" />
      </p>
      {children}
      <div role="log" aria-label={tr('{0} entries', title)} className="select-text">
        <ul>
          {entries.map((entry) => (
            <li key={entry.id} className="flex gap-3">
              <span className={cx('w-16 shrink-0', LEVELS[entry.level].className)}>
                {LEVELS[entry.level].label}
              </span>
              <span className="text-fg min-w-0 flex-1 wrap-break-word">{entry.text}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
