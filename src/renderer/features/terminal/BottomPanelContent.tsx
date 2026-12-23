import type { BottomTabId } from '@shared/types'
import { DEMO_DEBUG_LOG, DEMO_OUTPUT_LOG } from '../../mocks/terminal'
import { useWorkspaceStore } from '../../state/workspaceStore'
import { AiLogsView } from './AiLogsView'
import { LogView } from './LogView'
import { TerminalView } from './TerminalView'
import { tr } from '../../i18n/tr'

/** Structurally the workbench's `BottomPanelContentProps`; features do not import the workbench. */
export interface TerminalPanelProps {
  readonly tab: BottomTabId
  /** `false` while another tab is selected or the panel is not on screen. */
  readonly active: boolean
}

/** A folder on disk never shows the mock logs. */
function NotAvailable({ title }: { readonly title: string }) {
  return (
    <p className="text-body text-fg-secondary px-3 py-2">
      {title} {tr('is not available yet.')}
    </p>
  )
}

export function BottomPanelContent({ tab, active }: TerminalPanelProps) {
  const isLive = useWorkspaceStore((state) => state.project?.source === 'live')

  switch (tab) {
    case 'terminal':
      return <TerminalView active={active} />
    case 'output':
      return isLive ? (
        <NotAvailable title={tr('Output')} />
      ) : (
        <LogView title={tr('Output')} entries={DEMO_OUTPUT_LOG} />
      )
    case 'debug-console':
      return isLive ? (
        <NotAvailable title={tr('Debug Console')} />
      ) : (
        <LogView title={tr('Debug Console')} entries={DEMO_DEBUG_LOG} />
      )
    case 'ai-logs':
      return <AiLogsView />
    case 'problems':
      // Owned by the language feature; the coordinator composes it.
      return null
  }
}
