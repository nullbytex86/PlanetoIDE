import type { WorkspacePath } from '@shared/types'
import { useWorkspaceStore } from '../../state/workspaceStore'
import { DemoSearch } from './DemoSearch'
import { isSearchAvailable, LiveSearch, SearchUnavailable } from './LiveSearch'

export interface SearchPanelProps {
  /** Called after a result was opened, e.g. to bring the editor into view. */
  readonly onResultOpened?: (path: WorkspacePath) => void
}

/** `project.source` decides: an open folder is searched by main, the demo in memory. */
export function SearchPanel({ onResultOpened }: SearchPanelProps) {
  const live = useWorkspaceStore((state) => state.project?.source === 'live')
  if (!live) return <DemoSearch onResultOpened={onResultOpened} />
  return isSearchAvailable() ? (
    <LiveSearch onResultOpened={onResultOpened} />
  ) : (
    <SearchUnavailable />
  )
}
