/** Pure helpers for workspace paths and the lazily loaded file tree. */
import type { DirectoryEntry, DirectoryNode, FileTreeNode, WorkspacePath } from '@shared/types'
import { languageForName } from './languages'

/** `''` is the project root. */
export const parentOf = (path: WorkspacePath): WorkspacePath =>
  path.slice(0, Math.max(0, path.lastIndexOf('/')))

export const nameOf = (path: WorkspacePath): string => path.slice(path.lastIndexOf('/') + 1)

export const joinPath = (parent: WorkspacePath, name: string): WorkspacePath =>
  parent === '' ? name : `${parent}/${name}`

/** `true` for `base` itself and everything under it. */
export const isWithin = (path: WorkspacePath, base: WorkspacePath): boolean =>
  base === '' || path === base || path.startsWith(`${base}/`)

/** Rewrites the `from` prefix of a path; other paths are returned as they are. */
export const movePath = (
  path: WorkspacePath,
  from: WorkspacePath,
  to: WorkspacePath,
): WorkspacePath => (isWithin(path, from) ? to + path.slice(from.length) : path)

export function findNode(nodes: readonly FileTreeNode[], path: WorkspacePath): FileTreeNode | null {
  for (const node of nodes) {
    if (node.path === path) return node
    if (node.kind === 'directory' && isWithin(path, node.path)) {
      return findNode(node.children, path)
    }
  }
  return null
}

/** Every folder of the tree, parents before children. */
export function directoriesOf(nodes: readonly FileTreeNode[]): DirectoryNode[] {
  return nodes.flatMap((node) =>
    node.kind === 'directory' ? [node, ...directoriesOf(node.children)] : [],
  )
}

/** Nodes for a listing. Folders that were already there keep what they have loaded. */
export function nodesFromListing(
  parent: WorkspacePath,
  entries: readonly DirectoryEntry[],
  previous: readonly FileTreeNode[],
): FileTreeNode[] {
  return entries.map(({ name, kind, isLink }): FileTreeNode => {
    const path = joinPath(parent, name)
    // Links are listed but never followed.
    if (isLink) return { kind: 'file', path, name, languageId: null }
    if (kind === 'file') return { kind, path, name, languageId: languageForName(name) }
    const known = previous.find((node) => node.path === path)
    return known?.kind === 'directory'
      ? known
      : { kind, path, name, children: [], loadState: 'unloaded' }
  })
}

/** Returns the same array when `path` is not a folder of the tree. */
export function updateDirectory(
  nodes: readonly FileTreeNode[],
  path: WorkspacePath,
  update: (node: DirectoryNode) => DirectoryNode,
): readonly FileTreeNode[] {
  let changed = false
  const next = nodes.map((node) => {
    if (node.kind !== 'directory' || !isWithin(path, node.path)) return node
    if (node.path === path) {
      changed = true
      return update(node)
    }
    const children = updateDirectory(node.children, path, update)
    if (children === node.children) return node
    changed = true
    return { ...node, children }
  })
  return changed ? next : nodes
}

/** The tree after `from` was renamed to `to`; what was loaded under it stays loaded. */
export function renameNodes(
  nodes: readonly FileTreeNode[],
  from: WorkspacePath,
  to: WorkspacePath,
): readonly FileTreeNode[] {
  return nodes.map((node): FileTreeNode => {
    const path = movePath(node.path, from, to)
    const name = nameOf(path)
    if (node.kind === 'directory') {
      return { ...node, path, name, children: renameNodes(node.children, from, to) }
    }
    if (path === node.path) return node
    const languageId = node.languageId === null ? null : languageForName(name)
    return { ...node, path, name, languageId }
  })
}

export function removeNode(
  nodes: readonly FileTreeNode[],
  path: WorkspacePath,
): readonly FileTreeNode[] {
  return nodes
    .filter((node) => node.path !== path)
    .map((node) =>
      node.kind === 'directory' && isWithin(path, node.path)
        ? { ...node, children: removeNode(node.children, path) }
        : node,
    )
}
