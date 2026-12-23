import type { Diagnostic, DiagnosticSeverity, WorkspacePath } from '@shared/types'
import { useState, type KeyboardEvent } from 'react'
import { cx } from '../../components/ui/cx'
import { useWorkspaceStore } from '../../state/workspaceStore'
import { plural, SEVERITY } from './severity'
import { countDiagnostics } from './useDiagnostics'
import { tr } from '../../i18n/tr'

const ORDER: readonly DiagnosticSeverity[] = ['error', 'warning', 'info', 'hint']

/** E.g. "2 errors, 1 warning"; empty without diagnostics. */
export function summarize(diagnostics: readonly Diagnostic[]): string {
  const counts = countDiagnostics(diagnostics)
  return ORDER.filter((severity) => counts[severity] > 0)
    .map((severity) => plural(counts[severity], severity))
    .join(', ')
}

function groupByPath(
  diagnostics: readonly Diagnostic[],
): readonly (readonly [WorkspacePath, readonly Diagnostic[]])[] {
  const groups = new Map<WorkspacePath, Diagnostic[]>()
  for (const diagnostic of diagnostics) {
    const group = groups.get(diagnostic.path)
    if (group) group.push(diagnostic)
    else groups.set(diagnostic.path, [diagnostic])
  }
  return [...groups]
}

const keyOf = ({ path, range, severity, message }: Diagnostic): string =>
  `${path}:${range.start.line}:${range.start.column}:${severity}:${message}`

/** Arrow keys, Home and End walk the problems; Tab still works. */
function moveBetweenProblems(event: KeyboardEvent<HTMLElement>): void {
  const entries = [...event.currentTarget.querySelectorAll<HTMLElement>('[data-problem]')]
  const index = entries.findIndex((entry) => entry === document.activeElement)
  if (index < 0) return
  const targets: Partial<Record<string, number>> = {
    ArrowDown: index + 1,
    ArrowUp: index - 1,
    Home: 0,
    End: entries.length - 1,
  }
  const target = targets[event.key]
  if (target === undefined) return
  event.preventDefault()
  entries[target]?.focus()
}

export interface ProblemListProps {
  readonly diagnostics: readonly Diagnostic[]
  readonly onProblemOpened?: (path: WorkspacePath) => void
}

/** Problems grouped by file; choosing one reveals it in the editor. */
export function ProblemList({ diagnostics, onProblemOpened }: ProblemListProps) {
  const revealRange = useWorkspaceStore((state) => state.revealRange)
  const [current, setCurrent] = useState<string | null>(null)
  const [openError, setOpenError] = useState('')

  const open = async (diagnostic: Diagnostic) => {
    setCurrent(keyOf(diagnostic))
    const opened = await revealRange(diagnostic.path, diagnostic.range)
    setOpenError(opened.ok ? '' : opened.error.message)
    if (opened.ok) onProblemOpened?.(diagnostic.path)
  }

  return (
    <>
      {openError && (
        <p role="alert" className="text-label text-error shrink-0 px-3 py-1">
          {openError}
        </p>
      )}
      <div onKeyDown={moveBetweenProblems} className="min-h-0 flex-1 overflow-auto px-1 py-1">
        {groupByPath(diagnostics).map(([path, problems]) => (
          <section key={path} aria-label={path}>
            <h4 className="h-row-compact text-body flex items-center gap-2 px-2 font-semibold">
              <span className="min-w-0 truncate" title={path}>
                {path}
              </span>
              <span className="text-label text-fg-muted shrink-0 font-normal">
                {problems.length}
              </span>
            </h4>
            <ul>
              {problems.map((problem, index) => {
                const key = keyOf(problem)
                const { icon: Icon, label, className } = SEVERITY[problem.severity]
                const { line, column } = problem.range.start
                return (
                  <li key={`${key}:${index}`}>
                    <button
                      type="button"
                      data-problem
                      aria-current={key === current ? 'true' : undefined}
                      onClick={() => void open(problem)}
                      className={cx(
                        'h-row-compact text-body focus-visible:shadow-focus-inset flex w-full items-center gap-2 rounded-sm pr-2 pl-4 text-left outline-none',
                        key === current ? 'bg-selected' : 'hover:bg-hover active:bg-pressed',
                      )}
                    >
                      <Icon
                        aria-hidden="true"
                        className={cx('size-icon-sm shrink-0', className)}
                        strokeWidth={1.75}
                      />
                      <span className="sr-only">{label}: </span>
                      <span className="min-w-0 truncate" title={problem.message}>
                        {problem.message}
                      </span>
                      <span className="text-label text-fg-secondary ml-auto shrink-0 pl-2 whitespace-nowrap tabular-nums">
                        {problem.origin} {tr('· Ln')} {line}
                        {tr(', Col')} {column}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>
        ))}
      </div>
    </>
  )
}
