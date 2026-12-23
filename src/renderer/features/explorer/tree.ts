import type { DirectoryNode, FileTreeNode, WorkspacePath } from '@shared/types'

export interface TreeRow {
  readonly node: FileTreeNode
  /** 1-based, as `aria-level`. */
  readonly level: number
  readonly position: number
  readonly setSize: number
  readonly parentPath: WorkspacePath | null
  readonly expanded: boolean
}

/** Keeps files whose name matches and the folders leading to them; a matching folder keeps all. */
export function filterTree(nodes: readonly FileTreeNode[], query: string): readonly FileTreeNode[] {
  const needle = query.trim().toLowerCase()
  if (needle === '') return nodes
  return nodes.flatMap((node): FileTreeNode[] => {
    if (node.name.toLowerCase().includes(needle)) return [node]
    if (node.kind === 'file') return []
    const children = filterTree(node.children, needle)
    return children.length ? [{ ...node, children }] : []
  })
}

/** The rows on screen, top to bottom. */
export function visibleRows(
  nodes: readonly FileTreeNode[],
  isExpanded: (node: DirectoryNode) => boolean,
  level = 1,
  parentPath: WorkspacePath | null = null,
): TreeRow[] {
  return nodes.flatMap((node, index) => {
    const expanded = node.kind === 'directory' && isExpanded(node)
    const row: TreeRow = {
      node,
      level,
      position: index + 1,
      setSize: nodes.length,
      parentPath,
      expanded,
    }
    return node.kind === 'directory' && expanded
      ? [row, ...visibleRows(node.children, isExpanded, level + 1, node.path)]
      : [row]
  })
}
