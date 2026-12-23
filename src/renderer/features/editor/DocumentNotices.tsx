/** Bars above the editor about the active document's file on disk. */
import type { EditorDocument } from '@shared/types'
import { Info, TriangleAlert } from 'lucide-react'
import { mixedEolNotice, needsConflictBar } from './saveLogic'
import { tr } from '../../i18n/tr'

interface DocumentNoticesProps {
  readonly document: EditorDocument
  readonly isSaving: boolean
  readonly onReload: () => void
  readonly onOverwrite: () => void
  readonly onClose: () => void
}

const BAR = 'border-line bg-elevated text-label flex shrink-0 items-center gap-2 border-y px-3 py-1'
const BUTTON =
  'border-line hover:bg-hover active:bg-pressed focus-visible:shadow-focus-inset disabled:opacity-disabled h-6 shrink-0 rounded-sm border px-2 font-medium outline-none disabled:pointer-events-none'

export function DocumentNotices({
  document,
  isSaving,
  onReload,
  onOverwrite,
  onClose,
}: DocumentNoticesProps) {
  const deleted = document.disk?.diskVersion === null
  const eolNotice = mixedEolNotice(document)

  return (
    <>
      {needsConflictBar(document) && (
        <section aria-label={tr('File conflict')} className={BAR}>
          <TriangleAlert aria-hidden="true" className="size-icon-sm text-warning shrink-0" />
          <p className="min-w-0 flex-1">
            {deleted
              ? tr('This file was deleted on disk.')
              : tr('This file changed on disk since you started editing.')}
          </p>
          <button
            type="button"
            disabled={isSaving}
            onClick={deleted ? onOverwrite : onReload}
            className={BUTTON}
          >
            {deleted ? tr('Save Again') : tr('Reload from Disk')}
          </button>
          <button
            type="button"
            disabled={isSaving}
            onClick={deleted ? onClose : onOverwrite}
            className={BUTTON}
          >
            {deleted ? tr('Close') : tr('Overwrite')}
          </button>
        </section>
      )}
      {eolNotice && (
        <div role="note" className={BAR}>
          <Info aria-hidden="true" className="size-icon-sm text-info shrink-0" />
          <p className="min-w-0 flex-1">{eolNotice}</p>
        </div>
      )}
    </>
  )
}
