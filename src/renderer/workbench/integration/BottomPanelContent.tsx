import { ProblemsPanel } from '../../features/language'
import { BottomPanelContent as TerminalPanelContent } from '../../features/terminal'
import type { BottomPanelContentProps } from '../slots'
import { revealEditor } from './navigation'

export function BottomPanelContent({ tab, active }: BottomPanelContentProps) {
  if (tab === 'problems') return <ProblemsPanel onProblemOpened={revealEditor} />
  return <TerminalPanelContent tab={tab} active={active} />
}
