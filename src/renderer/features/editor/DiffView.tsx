/** A read-only comparison laid over the editor, with its own header and focus handling. */
import { X } from 'lucide-react'
import { lazy, Suspense, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { Badge } from '../../components/ui/Badge'
import { IconButton } from '../../components/ui/IconButton'
import { useDiffStore, type DiffContent } from '../../state/diffStore'
import { useWorkspaceStore } from '../../state/workspaceStore'
import { tr } from '../../i18n/tr'

// Monaco is large: it is fetched only when needed.
const DiffEditor = lazy(() => import('./DiffEditor'))

interface DiffViewProps {
  readonly diff: DiffContent
  /** Takes the focus back when the element that had it is gone. */
  readonly fallbackFocus: () => HTMLElement | null
}

export function DiffView({ diff, fallbackFocus }: DiffViewProps) {
  const rootRef = useRef<HTMLElement>(null)
  const titleId = useId()
  const closeDiff = useDiffStore((state) => state.closeDiff)
  const isDemo = useWorkspaceStore((state) => state.project?.source === 'demo')
  // Read while rendering: the commit makes the editor underneath inert, which drops its focus.
  const [origin] = useState(() => document.activeElement)
  const fallbackRef = useRef(fallbackFocus)

  useEffect(() => {
    fallbackRef.current = fallbackFocus
  }, [fallbackFocus])

  useLayoutEffect(() => {
    const root = rootRef.current
    if (!root) return
    root.querySelector<HTMLButtonElement>('button')?.focus()
    return () => {
      // Focus elsewhere means the user has already moved on.
      if (!root.contains(document.activeElement)) return
      // After the commit, when the editor underneath can take focus again.
      queueMicrotask(() => {
        // Still in the document: the effect was only run again, not removed.
        if (root.isConnected || useDiffStore.getState().diff) return
        if (document.activeElement !== document.body) return
        const usable =
          origin instanceof HTMLElement && origin !== document.body && origin.isConnected
        if (usable) origin.focus()
        if (document.activeElement === document.body) fallbackRef.current()?.focus()
      })
    }
  }, [origin])

  return (
    <section
      ref={rootRef}
      aria-labelledby={titleId}
      tabIndex={-1}
      data-testid="diff-view"
      className="bg-editor absolute inset-0 z-10 flex flex-col outline-none"
      onKeyDown={(event) => {
        // Monaco stops the Escape it uses itself, e.g. to close its find widget.
        if (event.key !== 'Escape') return
        event.preventDefault()
        event.stopPropagation()
        closeDiff()
      }}
    >
      <div className="border-line text-label flex shrink-0 items-center gap-2 border-b py-1 pr-2 pl-3">
        <h2 id={titleId} className="text-fg min-w-0 truncate font-semibold" title={diff.title}>
          {diff.title}
        </h2>
        <p className="text-fg-secondary min-w-0 flex-1 truncate">
          {diff.originalLabel} <span aria-hidden="true">→</span>
          <span className="sr-only">{tr('compared with')}</span> {diff.modifiedLabel}
        </p>
        <span className="text-fg-muted shrink-0">{tr('Read-only')}</span>
        {isDemo && <Badge kind="Demo" title={tr('Demo project: sample data')} />}
        <IconButton
          label={tr('Close diff')}
          tooltip={tr('Close (Esc)')}
          icon={X}
          onClick={closeDiff}
        />
      </div>
      <div className="relative min-h-0 flex-1">
        <div className="absolute inset-0">
          <Suspense
            fallback={
              <p role="status" className="text-label text-fg-secondary p-3">
                {tr('Loading diff…')}
              </p>
            }
          >
            <DiffEditor diff={diff} />
          </Suspense>
        </div>
      </div>
    </section>
  )
}
