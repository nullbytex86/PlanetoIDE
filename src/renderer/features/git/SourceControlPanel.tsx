import type { WorkspacePath } from '@shared/types'
import { useWorkspaceStore } from '../../state/workspaceStore'
import { DemoSourceControl } from './DemoSourceControl'
import { LiveSourceControl } from './LiveSourceControl'

export interface SourceControlPanelProps {
  /** Called after a changed file or its comparison was opened, to bring the editor into view. */
  readonly onChangeOpened?: (path: WorkspacePath) => void
}

/** `project.source` alone decides between the repository on disk and the demo. */
export function SourceControlPanel({ onChangeOpened }: SourceControlPanelProps) {
  const isLive = useWorkspaceStore((state) => state.project?.source === 'live')
  return isLive ? (
    <LiveSourceControl onChangeOpened={onChangeOpened} />
  ) : (
    <DemoSourceControl onChangeOpened={onChangeOpened} />
  )
}
