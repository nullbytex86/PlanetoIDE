/** Problems of a live folder: only the open files, as reported by the language server. */
import type { Diagnostic, WorkspacePath } from '@shared/types'
import { useMemo } from 'react'
import { useLanguageStore } from '../../state/languageStore'
import { ProblemList, summarize } from './ProblemList'
import { ProblemsHeader } from './ProblemsHeader'
import { countDiagnostics, type DiagnosticCounts } from './useDiagnostics'
import { tr } from '../../i18n/tr'

/** By path, then by position. */
export function useLiveDiagnostics(): readonly Diagnostic[] {
  const byPath = useLanguageStore((state) => state.diagnostics)
  return useMemo(
    () =>
      [...byPath.keys()]
        .sort()
        .flatMap((path) =>
          [...(byPath.get(path) ?? [])].sort(
            (first, second) =>
              first.range.start.line - second.range.start.line ||
              first.range.start.column - second.range.start.column,
          ),
        ),
    [byPath],
  )
}

/** Totals of the open files; `null` until the language server is ready. */
export function useLiveDiagnosticCounts(): DiagnosticCounts | null {
  const diagnostics = useLiveDiagnostics()
  const ready = useLanguageStore((state) => state.status === 'ready')
  return useMemo(() => (ready ? countDiagnostics(diagnostics) : null), [ready, diagnostics])
}

export function LiveProblems({
  onProblemOpened,
}: {
  readonly onProblemOpened?: (path: WorkspacePath) => void
}) {
  const diagnostics = useLiveDiagnostics()
  const workspaceId = useLanguageStore((state) => state.workspaceId)
  const status = useLanguageStore((state) => state.status)
  const message = useLanguageStore((state) => state.message)
  const notice = useLanguageStore((state) => state.notice)
  const restart = useLanguageStore((state) => state.restart)

  const summary =
    workspaceId === null
      ? tr('Language services are not available.')
      : status === 'starting'
        ? tr('Starting the language server...')
        : status === 'failed'
          ? (message ?? tr('The language server failed.'))
          : status === 'stopped'
            ? tr('Open a TypeScript or JavaScript file to check it.')
            : summarize(diagnostics) || tr('No problems in open files.')

  return (
    <div className="flex h-full min-h-0 w-full flex-col font-sans">
      <ProblemsHeader title={tr('Problems · Open files')}>
        <p role="status" className="text-fg-secondary min-w-0">
          {summary}
        </p>
        {status === 'failed' && (
          <button
            type="button"
            onClick={() => void restart()}
            className="text-fg border-line hover:bg-hover active:bg-pressed focus-visible:shadow-focus-inset shrink-0 rounded-sm border px-2 outline-none"
          >
            {tr('Restart language server')}
          </button>
        )}
        {notice && <p className="text-fg-secondary min-w-0">{notice}</p>}
      </ProblemsHeader>
      <ProblemList diagnostics={diagnostics} onProblemOpened={onProblemOpened} />
    </div>
  )
}
