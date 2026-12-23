/** The result list shared by the live and the demo search. */
import type { KeyboardEvent, ReactNode } from 'react'
import { cx } from '../../components/ui/cx'
import { FileTypeIcon } from '../explorer/FileTypeIcon'
import { polishCount, tr } from '../../i18n/tr'

export function FileSection({
  path,
  count,
  note,
  children,
}: {
  readonly path: string
  readonly count: number
  /** Why this file needs attention, e.g. its unsaved edits were not searched. */
  readonly note?: string
  readonly children: ReactNode
}) {
  return (
    <section aria-label={path}>
      <h3 className="h-row-compact text-body flex items-center gap-1.5 px-1 font-semibold">
        <FileTypeIcon name={path.slice(path.lastIndexOf('/') + 1)} />
        <span className="min-w-0 flex-1 truncate">{path}</span>
        <span className="text-label text-fg-muted shrink-0 font-normal">{count}</span>
      </h3>
      {note && <p className="text-caption text-warning px-1">{note}</p>}
      <ul>{children}</ul>
    </section>
  )
}

export function ResultRow({
  label,
  line,
  before,
  text,
  after,
  isCurrent,
  onOpen,
}: {
  readonly label: string
  readonly line: number
  readonly before: string
  readonly text: string
  readonly after: string
  readonly isCurrent: boolean
  readonly onOpen: () => void
}) {
  return (
    <li>
      <button
        type="button"
        data-result
        aria-current={isCurrent ? 'true' : undefined}
        aria-label={tr('{0}, line {1}: {2}{3}{4}', label, line, before, text, after)}
        onClick={onOpen}
        className={cx(
          'h-row-compact focus-visible:shadow-focus-inset flex w-full items-center gap-2 rounded-sm pr-2 pl-3 text-left outline-none',
          isCurrent ? 'bg-selected' : 'hover:bg-hover active:bg-pressed',
        )}
      >
        <span className="text-caption text-fg-secondary w-6 shrink-0 text-right">{line}</span>
        <span className="text-label min-w-0 flex-1 truncate font-mono whitespace-pre">
          {before}
          <mark className="bg-accent-fill text-accent-purple-soft rounded-xs">{text}</mark>
          {after}
        </span>
      </button>
    </li>
  )
}

/** Arrow keys walk the results; Tab still works. */
export function moveBetweenResults(event: KeyboardEvent<HTMLElement>): void {
  const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0
  if (step === 0) return
  const entries = [...event.currentTarget.querySelectorAll<HTMLElement>('[data-result]')]
  const index = entries.findIndex((entry) => entry === document.activeElement)
  const next = entries[index + step]
  if (!next) return
  event.preventDefault()
  next.focus()
}

export const plural = (count: number, noun: string, many = `${noun}s`) =>
  polishCount(count, noun) ?? `${count} ${count === 1 ? noun : many}`
