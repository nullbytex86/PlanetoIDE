import type { ReactNode } from 'react'
import { Badge } from '../../components/ui/Badge'
import { cx } from '../../components/ui/cx'
import { useLanguageStore } from '../../state/languageStore'
import { useWorkspaceStore } from '../../state/workspaceStore'
import { useLiveDiagnostics } from './LiveProblems'
import { plural, SEVERITY } from './severity'
import { countDiagnostics, useDiagnosticCounts, type DiagnosticCounts } from './useDiagnostics'
import { tr } from '../../i18n/tr'

export interface DiagnosticsStatusItemProps {
  /** Makes the item a button, e.g. to show the Problems tab. */
  readonly onOpen?: () => void
}

function Counts({ counts }: { readonly counts: DiagnosticCounts }) {
  return (['error', 'warning'] as const).map((severity) => {
    const { icon: Icon, className } = SEVERITY[severity]
    return (
      <span key={severity} className="flex items-center gap-1">
        <Icon
          aria-hidden="true"
          className={cx('size-icon-sm shrink-0', className)}
          strokeWidth={1.75}
        />
        <span aria-hidden="true">{counts[severity]}</span>
        <span className="sr-only">{plural(counts[severity], severity)}, </span>
      </span>
    )
  })
}

interface ItemProps extends DiagnosticsStatusItemProps {
  /** Tooltip that replaces the default one. */
  readonly title?: string | undefined
  readonly children: ReactNode
}

function Item({ onOpen, title, children }: ItemProps) {
  if (!onOpen) {
    return (
      <span title={title} className="flex h-full items-center gap-1.5 px-2">
        {children}
      </span>
    )
  }
  return (
    <button
      type="button"
      title={title ?? tr('Show Problems')}
      onClick={onOpen}
      className="hover:bg-hover active:bg-pressed focus-visible:shadow-focus-inset flex h-full items-center gap-1.5 px-2 outline-none"
    >
      {children}
    </button>
  )
}

/** Sample counts of the demo project. Renders nothing until they are known. */
function DemoStatusItem({ onOpen }: DiagnosticsStatusItemProps) {
  const counts = useDiagnosticCounts()
  if (!counts) return null
  return (
    <Item onOpen={onOpen}>
      <Counts counts={counts} />
      <Badge kind="Preview" title={tr('Sample data, not real code analysis')} />
    </Item>
  )
}

/** Counts of the open files; no numbers before the language server is ready. */
function LiveStatusItem({ onOpen }: DiagnosticsStatusItemProps) {
  const diagnostics = useLiveDiagnostics()
  const status = useLanguageStore((state) => state.status)
  const notice = useLanguageStore((state) => state.notice)
  const message = useLanguageStore((state) => state.message)
  return (
    <>
      {status !== 'stopped' && (
        <Item
          onOpen={onOpen}
          title={
            message ?? (status === 'ready' ? tr('Show Problems (open files only)') : undefined)
          }
        >
          {status === 'ready' ? (
            <>
              <Counts counts={countDiagnostics(diagnostics)} />
            </>
          ) : status === 'starting' ? (
            <span>{tr('Language server starting...')}</span>
          ) : (
            <>
              <SEVERITY.error.icon
                aria-hidden="true"
                className={cx('size-icon-sm shrink-0', SEVERITY.error.className)}
                strokeWidth={1.75}
              />
              <span>{tr('Language server not running')}</span>
            </>
          )}
        </Item>
      )}
      <span role="status" className="flex h-full items-center truncate">
        {notice && <span className="px-2">{notice}</span>}
      </span>
    </>
  )
}

/** Status bar item with error and warning counts. */
export function DiagnosticsStatusItem(props: DiagnosticsStatusItemProps) {
  const isLive = useWorkspaceStore((state) => state.project?.source === 'live')
  return isLive ? <LiveStatusItem {...props} /> : <DemoStatusItem {...props} />
}
