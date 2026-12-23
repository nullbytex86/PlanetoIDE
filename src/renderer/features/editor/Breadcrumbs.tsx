import type { EditorDocument } from '@shared/types'
import { ChevronRight } from 'lucide-react'
import { tr } from '../../i18n/tr'

interface BreadcrumbsProps {
  readonly projectName: string | null
  readonly document: EditorDocument
  readonly onFocusDamping: (() => void) | null
}

export function Breadcrumbs({ projectName, document }: BreadcrumbsProps) {
  const segments = [...(projectName ? [projectName] : []), ...document.path.split('/')]

  return (
    <div className="h-breadcrumbs border-line text-label text-fg-muted flex shrink-0 items-center gap-2 border-b px-3">
      <nav aria-label={tr('Breadcrumbs')} className="min-w-0 flex-1 overflow-hidden">
        <ol className="flex items-center gap-0.5 whitespace-nowrap">
          {segments.map((segment, index) => {
            const last = index === segments.length - 1
            return (
              <li
                key={segments.slice(0, index + 1).join('/')}
                aria-current={last ? 'page' : undefined}
                className="flex items-center gap-0.5"
              >
                {index > 0 && <ChevronRight aria-hidden="true" className="size-icon-sm" />}
                <span className={last ? 'text-fg-secondary' : undefined}>{segment}</span>
              </li>
            )
          })}
        </ol>
      </nav>
      {document.isReadOnly && <span>{tr('Read-only')}</span>}
    </div>
  )
}
