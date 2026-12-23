import type { EditorDocument, WorkspacePath } from '@shared/types'
import { X } from 'lucide-react'
import { useEffect, useRef, type KeyboardEvent } from 'react'
import { cx } from '../../components/ui/cx'
import { FileIcon } from './FileIcon'
import { tr } from '../../i18n/tr'

export const EDITOR_PANEL_ID = 'editor-tabpanel'
export const editorTabId = (path: WorkspacePath): string => `editor-tab-${path}`

interface EditorTabsProps {
  readonly documents: readonly EditorDocument[]
  readonly activePath: WorkspacePath | null
  readonly onSelect: (path: WorkspacePath) => void
  readonly onClose: (path: WorkspacePath) => void
}

/** Arrows, Home and End move and select; Delete closes. */
export function EditorTabs({ documents, activePath, onSelect, onClose }: EditorTabsProps) {
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    listRef.current
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [activePath])

  const handleKeyDown = (event: KeyboardEvent, index: number) => {
    const document = documents[index]
    if (!document) return
    if (event.key === 'Delete') {
      event.preventDefault()
      onClose(document.path)
      return
    }
    const count = documents.length
    const targets: Record<string, number> = {
      ArrowLeft: (index - 1 + count) % count,
      ArrowRight: (index + 1) % count,
      Home: 0,
      End: count - 1,
    }
    const targetIndex = targets[event.key]
    const next = targetIndex === undefined ? undefined : documents[targetIndex]
    if (!next) return
    event.preventDefault()
    onSelect(next.path)
    listRef.current?.querySelectorAll<HTMLElement>('[role="tab"]')[targetIndex ?? 0]?.focus()
  }

  return (
    <div
      ref={listRef}
      role="tablist"
      aria-label={tr('Open files')}
      className="h-tab border-line bg-panel flex shrink-0 items-stretch overflow-x-auto border-b [scrollbar-width:none]"
    >
      {documents.map((document, index) => {
        const selected = document.path === activePath
        return (
          <div
            key={document.path}
            role="presentation"
            onMouseDown={(event) => {
              // Middle click closes; prevent autoscroll.
              if (event.button === 1) event.preventDefault()
            }}
            onAuxClick={(event) => {
              if (event.button === 1) onClose(document.path)
            }}
            className={cx(
              'group border-line flex shrink-0 items-center border-t-2 border-r pr-1',
              selected ? 'border-t-accent-purple bg-editor' : 'hover:bg-hover border-t-transparent',
            )}
          >
            <button
              type="button"
              role="tab"
              id={editorTabId(document.path)}
              aria-selected={selected}
              aria-controls={EDITOR_PANEL_ID}
              aria-label={
                document.isDirty ? tr('{0}, unsaved changes', document.name) : document.name
              }
              tabIndex={selected ? 0 : -1}
              title={document.path}
              onClick={() => onSelect(document.path)}
              onKeyDown={(event) => handleKeyDown(event, index)}
              className={cx(
                'text-body focus-visible:shadow-focus-inset flex h-full items-center gap-1.5 pr-1.5 pl-3 whitespace-nowrap outline-none',
                selected ? 'text-fg' : 'text-fg-secondary',
              )}
            >
              <FileIcon languageId={document.languageId} />
              {document.name}
              {document.isDirty && (
                <span aria-hidden="true" className="bg-accent-orange size-2 rounded-full" />
              )}
            </button>
            <button
              type="button"
              aria-label={tr('Close {0}', document.name)}
              title={tr('Close (Ctrl+W)')}
              tabIndex={selected ? 0 : -1}
              onClick={() => onClose(document.path)}
              className={cx(
                'text-fg-secondary hover:bg-hover hover:text-fg active:bg-pressed focus-visible:shadow-focus-inset flex size-[18px] items-center justify-center rounded-xs outline-none',
                !selected && 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100',
              )}
            >
              <X aria-hidden="true" className="size-icon-sm" />
            </button>
          </div>
        )
      })}
    </div>
  )
}
