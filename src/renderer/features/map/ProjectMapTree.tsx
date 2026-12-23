import { MAP_CATEGORIES, type MapCategory, type ProjectMapNode } from '@shared/map'
import type { WorkspacePath } from '@shared/types'
import {
  ChevronDown,
  ChevronRight,
  Code2,
  Cpu,
  FileCode2,
  FolderCog,
  Image as ImageIcon,
  LayoutTemplate,
  Network,
  Palette,
  RefreshCw,
  Search,
  Server,
  Sparkles,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Badge } from '../../components/ui/Badge'
import { cx } from '../../components/ui/cx'
import { IconButton } from '../../components/ui/IconButton'
import { useT } from '../../i18n'
import { useAiStore } from '../../state/aiStore'
import { useMapStore } from '../../state/mapStore'
import { useWorkspaceStore } from '../../state/workspaceStore'
import { tr } from '../../i18n/tr'

const CATEGORY_ICONS: Readonly<Record<MapCategory, LucideIcon>> = {
  Design: Palette,
  Pages: LayoutTemplate,
  Logic: Cpu,
  Backend: Server,
  Assets: ImageIcon,
  Configuration: FolderCog,
}

export function editNodeWithAi(node: ProjectMapNode): void {
  useAiStore.getState().attachChip(
    {
      id: `component:${node.id}`,
      kind: 'component',
      label: `${node.category} / ${node.name}`,
      detail: `${node.path}:${node.startLine}-${node.endLine}`,
    },
    true,
  )
}

export async function openMapNode(
  node: ProjectMapNode,
  onFileOpened?: (path: WorkspacePath) => void,
): Promise<void> {
  const pos = { line: node.startLine, column: 1 }
  await useWorkspaceStore.getState().revealRange(node.path, { start: pos, end: pos })
  onFileOpened?.(node.path)
}

export function ProjectMapTree({
  onFileOpened,
}: {
  readonly onFileOpened?: (path: WorkspacePath) => void
}) {
  const t = useT()
  const snapshot = useMapStore((state) => state.snapshot)
  const status = useMapStore((state) => state.status)
  const errorMessage = useMapStore((state) => state.errorMessage)
  const scan = useMapStore((state) => state.scan)
  const setGraphOpen = useMapStore((state) => state.setGraphOpen)
  const [query, setQuery] = useState('')
  const [collapsed, setCollapsed] = useState<Readonly<Record<string, boolean>>>({})

  useEffect(() => {
    if (status === 'idle') void scan()
  }, [status, scan])

  const grouped = useMemo(() => {
    const q = query.trim().toLowerCase()
    const nodes = (snapshot?.nodes ?? []).filter(
      (node) =>
        q === '' ||
        node.name.toLowerCase().includes(q) ||
        node.path.toLowerCase().includes(q) ||
        node.category.toLowerCase().includes(q),
    )
    return MAP_CATEGORIES.map((category) => ({
      category,
      nodes: nodes.filter((node) => node.category === category),
    })).filter((group) => group.nodes.length > 0)
  }, [snapshot, query])

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-line flex shrink-0 items-center justify-between gap-1 border-b px-2 py-1.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="text-label text-fg-secondary truncate font-medium">
            {snapshot ? tr('{0} nodes', snapshot.nodes.length) : tr('Project Map')}
          </span>
          {snapshot?.source === 'demo' && <Badge kind="Demo" />}
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          <IconButton
            label={t('map.graphView')}
            icon={Network}
            onClick={() => setGraphOpen(true)}
          />
          <IconButton label={t('map.rescan')} icon={RefreshCw} onClick={() => void scan()} />
        </div>
      </div>

      <div className="shrink-0 px-2 pt-2 pb-1">
        <div className="relative">
          <Search
            aria-hidden="true"
            className="size-icon-sm text-fg-muted pointer-events-none absolute top-1/2 left-2 -translate-y-1/2"
          />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={tr('Filter components...')}
            aria-label={tr('Filter project map')}
            className="h-control border-line-control bg-input text-label text-fg placeholder:text-fg-muted focus-visible:shadow-focus-inset w-full rounded-sm border pr-2 pl-7 outline-none"
          />
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto px-1 pb-2">
        {status === 'loading' && (
          <p className="text-label text-fg-secondary px-2 py-3">
            {tr('Analyzing project structure...')}
          </p>
        )}
        {status === 'error' && (
          <p role="alert" className="text-label text-error px-2 py-3">
            {errorMessage ?? tr('Could not analyze project.')}
          </p>
        )}
        {status === 'ready' && grouped.length === 0 && (
          <p className="text-label text-fg-secondary px-2 py-3">{tr('No matching components.')}</p>
        )}
        {grouped.map(({ category, nodes }) => {
          const isCollapsed = collapsed[category] === true
          const CatIcon = CATEGORY_ICONS[category]
          return (
            <div key={category} className="mt-1">
              <button
                type="button"
                aria-expanded={!isCollapsed}
                onClick={() => setCollapsed((prev) => ({ ...prev, [category]: !prev[category] }))}
                className="h-row-compact hover:bg-hover focus-visible:shadow-focus-inset flex w-full items-center gap-1.5 rounded-sm px-1.5 text-left outline-none"
              >
                {isCollapsed ? (
                  <ChevronRight
                    aria-hidden="true"
                    className="size-icon-sm text-fg-muted shrink-0"
                  />
                ) : (
                  <ChevronDown aria-hidden="true" className="size-icon-sm text-fg-muted shrink-0" />
                )}
                <CatIcon aria-hidden="true" className="size-icon-sm text-accent-cyan shrink-0" />
                <span className="text-label text-fg min-w-0 flex-1 truncate font-semibold">
                  {category}
                </span>
                <span className="text-caption text-fg-muted tabular-nums">{nodes.length}</span>
              </button>
              {!isCollapsed && (
                <ul className="border-line ml-3 border-l pl-1">
                  {nodes.map((node) => (
                    <li
                      key={node.id}
                      className="group hover:bg-hover flex items-center gap-1 rounded-sm pr-1"
                    >
                      <button
                        type="button"
                        title={`${node.path}:${node.startLine}`}
                        onClick={() => void openMapNode(node, onFileOpened)}
                        className="h-row-compact focus-visible:shadow-focus-inset flex min-w-0 flex-1 items-center gap-1.5 rounded-sm px-1.5 text-left outline-none"
                      >
                        {node.kind === 'component' ? (
                          <Code2
                            aria-hidden="true"
                            className="size-icon-sm text-accent-purple shrink-0"
                          />
                        ) : (
                          <FileCode2
                            aria-hidden="true"
                            className="size-icon-sm text-fg-secondary shrink-0"
                          />
                        )}
                        <span className="text-body text-fg min-w-0 truncate">{node.name}</span>
                      </button>
                      <button
                        type="button"
                        aria-label={`${t('map.editWithAi')}: ${node.name}`}
                        title={`${t('map.editWithAi')} (${node.category} / ${node.name})`}
                        onClick={() => editNodeWithAi(node)}
                        className={cx(
                          'text-accent-purple hover:bg-accent-fill focus-visible:shadow-focus-inset flex size-6 shrink-0 items-center justify-center rounded-sm outline-none',
                        )}
                      >
                        <Sparkles aria-hidden="true" className="size-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
