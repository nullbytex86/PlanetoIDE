import type { WorkspacePath } from '@shared/types'
import { Badge } from '../../components/ui/Badge'
import { languageService } from '../../mocks/language'
import { useWorkspaceStore } from '../../state/workspaceStore'
import { LiveProblems } from './LiveProblems'
import { ProblemList, summarize } from './ProblemList'
import { ProblemsHeader } from './ProblemsHeader'
import { useDiagnostics } from './useDiagnostics'
import { tr } from '../../i18n/tr'

export interface ProblemsPanelProps {
  /** Called after a problem was opened, e.g. to bring the editor into view. */
  readonly onProblemOpened?: (path: WorkspacePath) => void
}

/** Sample diagnostics of the demo project. */
function DemoProblems({ onProblemOpened }: ProblemsPanelProps) {
  const result = useDiagnostics()
  const diagnostics = result?.ok ? result.value : []
  const summary = !result
    ? tr('Loading sample diagnostics...')
    : !result.ok
      ? result.error.message
      : summarize(diagnostics) || tr('No sample diagnostics.')

  return (
    <div className="flex h-full min-h-0 w-full flex-col font-sans">
      <ProblemsHeader title={tr('Language Services · Preview')}>
        <Badge
          kind="Demo"
          title={
            languageService.availability.state === 'available'
              ? undefined
              : languageService.availability.reason
          }
        />
        <p role="status" className="text-fg-secondary min-w-0">
          {summary}
        </p>
        <p
          className="text-fg-muted min-w-0 flex-1 truncate"
          title={tr('Sample data, not code analysis.')}
        >
          {tr('Sample data, not code analysis.')}
        </p>
      </ProblemsHeader>
      <ProblemList diagnostics={diagnostics} onProblemOpened={onProblemOpened} />
    </div>
  )
}

/** Body of the Problems tab. A live folder never shows sample data. */
export function ProblemsPanel(props: ProblemsPanelProps) {
  const isLive = useWorkspaceStore((state) => state.project?.source === 'live')
  return isLive ? <LiveProblems {...props} /> : <DemoProblems {...props} />
}
