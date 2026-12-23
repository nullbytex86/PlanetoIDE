import { useWorkspaceStore } from '../../state/workspaceStore'
import { DemoTerminalView } from './DemoTerminalView'
import { LiveTerminal } from './LiveTerminal'

/** The Demo terminal without a folder on disk (also in a browser), real shells otherwise. */
export function TerminalView({ active }: { readonly active: boolean }) {
  const isLive = useWorkspaceStore((state) => state.project?.source === 'live')
  return isLive ? <LiveTerminal active={active} /> : <DemoTerminalView active={active} />
}
