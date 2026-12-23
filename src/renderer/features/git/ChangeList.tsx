import type { GitChangeKind, GitFileChange, WorkspacePath } from '@shared/types'
import { useId, type ReactNode } from 'react'
import { cx } from '../../components/ui/cx'
import { tr } from '../../i18n/tr'

/** The letter and the word carry the meaning; the colour only supports them. */
const KINDS: Readonly<Record<GitChangeKind, { letter: string; word: string; className: string }>> =
  {
    added: { letter: 'A', word: tr('Added'), className: 'text-success' },
    modified: { letter: 'M', word: tr('Modified'), className: 'text-warning' },
    deleted: { letter: 'D', word: tr('Deleted'), className: 'text-error' },
    renamed: { letter: 'R', word: tr('Renamed'), className: 'text-info' },
    untracked: { letter: 'U', word: tr('Untracked'), className: 'text-success' },
    conflicted: { letter: 'C', word: tr('Conflicted'), className: 'text-error' },
  }

interface ChangeListProps {
  readonly title: string
  readonly changes: readonly GitFileChange[]
  readonly activePath: WorkspacePath | null
  /** What a click on the file does, for its accessible name. */
  readonly openLabel: string
  readonly onOpen: (change: GitFileChange) => void
  readonly renderActions: (change: GitFileChange, name: string) => ReactNode
  /** Actions for the whole group. */
  readonly headerAction?: ReactNode
}

export function ChangeList({
  title,
  changes,
  activePath,
  openLabel,
  onOpen,
  renderActions,
  headerAction,
}: ChangeListProps) {
  const headingId = useId()
  if (changes.length === 0) return null

  return (
    <section aria-labelledby={headingId} className="pt-2">
      <div className="flex min-h-7 items-center gap-1 pl-2">
        <h3
          id={headingId}
          className="text-label text-fg-muted flex min-w-0 flex-1 items-center justify-between gap-2 font-semibold"
        >
          <span className="truncate">{title}</span>
          <span className="min-w-4 shrink-0 text-center">{changes.length}</span>
        </h3>
        {headerAction}
      </div>
      <ul>
        {changes.map((change) => {
          const { path, kind, staged, originalPath } = change
          const slash = path.lastIndexOf('/')
          const name = path.slice(slash + 1)
          const folder = path.slice(0, Math.max(slash, 0))
          const { letter, word, className } = KINDS[kind]
          const active = path === activePath
          const from = originalPath === undefined ? '' : tr(' from {0}', originalPath)
          return (
            <li
              key={path}
              className={cx(
                'flex items-center gap-1 rounded-sm',
                active ? 'bg-selected' : 'hover:bg-hover',
              )}
            >
              <button
                type="button"
                title={`${path} (${word}${from})`}
                aria-label={`${path}, ${word}${from}, ${staged ? tr('staged') : tr('not staged')}. ${openLabel}`}
                aria-current={active ? 'true' : undefined}
                onClick={() => onOpen(change)}
                className="h-control active:bg-pressed focus-visible:shadow-focus-inset flex min-w-0 flex-1 items-center gap-1.5 rounded-sm pl-2 text-left outline-none"
              >
                <span className="text-body text-fg truncate">{name}</span>
                <span className="text-label text-fg-secondary min-w-0 flex-1 truncate">
                  {folder}
                </span>
                <span
                  aria-hidden="true"
                  className={cx('text-label w-4 shrink-0 text-center font-semibold', className)}
                >
                  {letter}
                </span>
              </button>
              {renderActions(change, name)}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
