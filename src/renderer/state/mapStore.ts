import type { ProjectMapNode, ProjectMapSnapshot } from '@shared/map'
import type { WorkspacePath } from '@shared/types'
import { create } from 'zustand'
import { planeto } from '../services/planeto'
import { useWorkspaceStore } from './workspaceStore'
import { tr } from '../i18n/tr'

const DEMO_NODES: readonly ProjectMapNode[] = [
  {
    id: 'src/components/TopBar.tsx#topbar',
    name: 'TopBar',
    category: 'Design',
    kind: 'component',
    path: 'src/components/TopBar.tsx' as WorkspacePath,
    startLine: 1,
    endLine: 11,
    symbol: 'renderTopBar',
    children: ['Logo', tr('Navigation'), tr('Actions')],
    dependencies: ['src/styles/theme.css'],
  },
  {
    id: 'src/styles/theme.css#theme',
    name: 'Theme Styles (theme.css)',
    category: 'Design',
    kind: 'style',
    path: 'src/styles/theme.css' as WorkspacePath,
    startLine: 1,
    endLine: 16,
    symbol: null,
    children: [],
    dependencies: [],
  },
  {
    id: 'src/app.ts#entry',
    name: 'App Entry (app.ts)',
    category: 'Logic',
    kind: 'module',
    path: 'src/app.ts' as WorkspacePath,
    startLine: 1,
    endLine: 21,
    symbol: 'startApp',
    children: ['startApp'],
    dependencies: ['src/components/TopBar.tsx'],
  },
  {
    id: 'package.json#config',
    name: 'package.json',
    category: 'Configuration',
    kind: 'config',
    path: 'package.json' as WorkspacePath,
    startLine: 1,
    endLine: 10,
    symbol: null,
    children: [],
    dependencies: [],
  },
]

interface MapState {
  readonly snapshot: ProjectMapSnapshot | null
  readonly status: 'idle' | 'loading' | 'ready' | 'error'
  readonly errorMessage: string | null
  readonly graphOpen: boolean
  scan(): Promise<void>
  setGraphOpen(open: boolean): void
}

export const useMapStore = create<MapState>()((set) => ({
  snapshot: null,
  status: 'idle',
  errorMessage: null,
  graphOpen: false,

  setGraphOpen: (graphOpen) => set({ graphOpen }),

  scan: async () => {
    const project = useWorkspaceStore.getState().project
    if (!project || project.source !== 'live' || !planeto.map) {
      set({
        status: 'ready',
        errorMessage: null,
        snapshot: {
          workspaceId: project?.id ?? 'demo',
          nodes: DEMO_NODES,
          scannedFiles: DEMO_NODES.length,
          truncated: false,
          source: 'demo',
        },
      })
      return
    }
    const workspaceId = project.id
    set({ status: 'loading', errorMessage: null })
    const result = await planeto.map.scan(workspaceId)
    if (useWorkspaceStore.getState().project?.id !== workspaceId) return
    if (result.ok) {
      set({ snapshot: result.value, status: 'ready', errorMessage: null })
    } else {
      set({ status: 'error', errorMessage: result.error.message })
    }
  },
}))

useWorkspaceStore.subscribe((state, previous) => {
  if (state.project?.id !== previous.project?.id) {
    useMapStore.setState({ snapshot: null, status: 'idle', errorMessage: null })
  }
})
