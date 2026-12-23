import type { ProjectInfo } from '@shared/types'
import { DEMO_PROJECT } from '../services/project'
import { useWorkspaceStore } from '../state/workspaceStore'

/** The open project; the demo stands in until the workspace has loaded. */
export function useProject(): ProjectInfo {
  return useWorkspaceStore((state) => state.project) ?? DEMO_PROJECT
}

/** True for a folder on disk, where sample data must not pass as its data. */
export function useIsLiveProject(): boolean {
  return useProject().source === 'live'
}
