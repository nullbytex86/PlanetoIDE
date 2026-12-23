import { MAP_CATEGORIES, type MapCategory, type ProjectMapNode } from '@shared/map'
import { Code2, RefreshCw, Sparkles, X, ZoomIn, ZoomOut } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Badge } from '../../components/ui/Badge'
import { cx } from '../../components/ui/cx'
import { IconButton } from '../../components/ui/IconButton'
import { Modal } from '../../components/ui/Modal'
import { useMapStore } from '../../state/mapStore'
import { editNodeWithAi, openMapNode } from './ProjectMapTree'
import { tr } from '../../i18n/tr'

export function ProjectMapGraphModal() {
  const open = useMapStore((state) => state.graphOpen)
  const snapshot = useMapStore((state) => state.snapshot)
  const scan = useMapStore((state) => state.scan)
  const setGraphOpen = useMapStore((state) => state.setGraphOpen)

  const [categoryFilter, setCategoryFilter] = useState<MapCategory | 'All'>('All')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [zoom, setZoom] = useState(1)

  const columns = useMemo(() => {
    const nodes = snapshot?.nodes ?? []
    const cats = categoryFilter === 'All' ? MAP_CATEGORIES : [categoryFilter]
    return cats
      .map((category) => ({
        category,
        nodes: nodes.filter((node) => node.category === category).slice(0, 20),
      }))
      .filter((col) => col.nodes.length > 0)
  }, [snapshot, categoryFilter])

  const selected: ProjectMapNode | undefined = (snapshot?.nodes ?? []).find(
    (node) => node.id === selectedId,
  )

  if (!open) return null

  return (
    <Modal
      label={tr('Planeto Map — Graph View')}
      onClose={() => setGraphOpen(false)}
      className="m-auto h-[min(44rem,88vh)] w-[min(68rem,calc(100vw-2rem))]"
    >
      <div className="flex h-full flex-col">
        <header className="border-line flex shrink-0 items-center justify-between gap-2 border-b px-4 py-2.5">
          <div className="flex items-center gap-2">
            <h2 className="text-heading font-semibold">{tr('Planeto Map — Graph View')}</h2>
            {snapshot?.source === 'demo' && <Badge kind="Demo" />}
            {snapshot && (
              <span className="text-label text-fg-secondary">
                {snapshot.nodes.length} {tr('nodes ·')} {snapshot.scannedFiles} {tr('files')}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1">
            <IconButton
              label={tr('Zoom out')}
              icon={ZoomOut}
              onClick={() => setZoom((z) => Math.max(0.6, Number((z - 0.1).toFixed(2))))}
            />
            <span className="text-label text-fg-secondary w-11 text-center tabular-nums">
              {Math.round(zoom * 100)}%
            </span>
            <IconButton
              label={tr('Zoom in')}
              icon={ZoomIn}
              onClick={() => setZoom((z) => Math.min(1.4, Number((z + 0.1).toFixed(2))))}
            />
            <IconButton label={tr('Rescan project')} icon={RefreshCw} onClick={() => void scan()} />
            <IconButton label={tr('Close graph')} icon={X} onClick={() => setGraphOpen(false)} />
          </div>
        </header>

        <div className="border-line flex shrink-0 flex-wrap items-center gap-1.5 border-b px-4 py-2">
          {(['All', ...MAP_CATEGORIES] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              aria-pressed={categoryFilter === cat}
              onClick={() => setCategoryFilter(cat)}
              className={cx(
                'text-label h-7 rounded-sm border px-2.5 outline-none',
                categoryFilter === cat
                  ? 'border-line-active bg-accent-fill text-fg font-medium'
                  : 'border-line bg-card text-fg-secondary hover:bg-hover hover:text-fg',
              )}
            >
              {tr(cat)}
            </button>
          ))}
        </div>

        <div className="flex min-h-0 flex-1">
          <div className="bg-canvas min-h-0 flex-1 overflow-auto p-5">
            <div
              style={{ transform: `scale(${zoom})`, transformOrigin: 'top left' }}
              className="flex items-start gap-5"
            >
              {columns.map(({ category, nodes }) => (
                <section
                  key={category}
                  className="border-line bg-sidebar w-56 shrink-0 rounded-md border p-2.5"
                >
                  <h3 className="text-label text-accent-cyan mb-2 font-semibold">
                    {tr(category)} ({nodes.length})
                  </h3>
                  <ul className="flex flex-col gap-1.5">
                    {nodes.map((node) => {
                      const active = node.id === selectedId
                      return (
                        <li key={node.id}>
                          <div
                            className={cx(
                              'border-line bg-card flex items-center justify-between gap-1 rounded-sm border p-2',
                              active && 'border-line-active bg-accent-fill',
                            )}
                          >
                            <button
                              type="button"
                              onClick={() => setSelectedId(node.id)}
                              className="min-w-0 flex-1 text-left outline-none"
                            >
                              <p className="text-body text-fg truncate font-medium">{node.name}</p>
                              <p className="text-caption text-fg-secondary truncate">
                                {node.path}:{node.startLine}
                              </p>
                            </button>
                            <button
                              type="button"
                              aria-label={tr('Edit {0} with AI', node.name)}
                              onClick={() => {
                                editNodeWithAi(node)
                                setGraphOpen(false)
                              }}
                              className="text-accent-purple hover:bg-hover flex size-6 shrink-0 items-center justify-center rounded-sm"
                            >
                              <Sparkles aria-hidden="true" className="size-3.5" />
                            </button>
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                </section>
              ))}
            </div>
          </div>

          {selected && (
            <aside className="border-line bg-sidebar flex w-64 shrink-0 flex-col gap-3 border-l p-4">
              <div>
                <p className="text-caption text-accent-cyan font-semibold">
                  {tr(selected.category)}
                </p>
                <h3 className="text-heading text-fg mt-0.5 font-semibold">{selected.name}</h3>
                <p className="text-label text-fg-secondary mt-1 break-all">
                  {selected.path} (L{selected.startLine}–L{selected.endLine})
                </p>
              </div>
              {selected.children.length > 0 && (
                <div>
                  <p className="text-caption text-fg-muted mb-1 font-semibold">
                    {tr('JSX Children')}
                  </p>
                  <div className="flex flex-wrap gap-1">
                    {selected.children.slice(0, 12).map((child) => (
                      <span
                        key={child}
                        className="border-line bg-card text-caption text-fg-secondary rounded-xs border px-1.5 py-0.5"
                      >
                        {child}
                      </span>
                    ))}
                  </div>
                </div>
              )}
              <div className="mt-auto flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => {
                    void openMapNode(selected)
                    setGraphOpen(false)
                  }}
                  className="h-control border-line-control bg-card text-label text-fg hover:bg-hover flex items-center justify-center gap-1.5 rounded-sm border font-medium"
                >
                  <Code2 aria-hidden="true" className="size-icon-sm" />
                  {tr('Open Code')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    editNodeWithAi(selected)
                    setGraphOpen(false)
                  }}
                  className="h-control bg-accent-purple text-on-accent flex items-center justify-center gap-1.5 rounded-sm text-xs font-semibold"
                >
                  <Sparkles aria-hidden="true" className="size-icon-sm" />
                  {tr('Edit with AI')}
                </button>
              </div>
            </aside>
          )}
        </div>
      </div>
    </Modal>
  )
}
