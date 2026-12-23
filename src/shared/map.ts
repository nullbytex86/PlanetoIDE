import type { DataSource, OperationResult, WorkspacePath } from './types'

export const MAP_CATEGORIES = [
  'Design',
  'Pages',
  'Logic',
  'Backend',
  'Assets',
  'Configuration',
] as const

export type MapCategory = (typeof MAP_CATEGORIES)[number]

export type MapNodeKind =
  'component' | 'page' | 'store' | 'hook' | 'service' | 'style' | 'asset' | 'config' | 'module'

export interface ProjectMapNode {
  readonly id: string
  readonly name: string
  readonly category: MapCategory
  readonly kind: MapNodeKind
  readonly path: WorkspacePath
  readonly startLine: number
  readonly endLine: number
  readonly symbol: string | null
  readonly children: readonly string[]
  readonly dependencies: readonly string[]
}

export interface ProjectMapSnapshot {
  readonly workspaceId: string
  readonly nodes: readonly ProjectMapNode[]
  readonly scannedFiles: number
  readonly truncated: boolean
  readonly source: DataSource
}

export const MAP_INVOKE = {
  scan: 'map:scan',
} as const

export const MAP_INVOKE_ALLOWLIST = [MAP_INVOKE.scan] as const

export interface MapInvokeMap {
  [MAP_INVOKE.scan]: {
    args: [workspaceId: string]
    result: OperationResult<ProjectMapSnapshot>
  }
}

export interface PlanetoMapApi {
  scan(workspaceId: string): Promise<OperationResult<ProjectMapSnapshot>>
}
