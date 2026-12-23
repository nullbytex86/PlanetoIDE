import { X } from 'lucide-react'
import { createPortal } from 'react-dom'
import { tr } from '../../i18n/tr'

export interface Message {
  readonly kind: 'status' | 'error'
  readonly text: string
}

const BOX =
  'border-line-strong bg-popover shadow-popover text-label pointer-events-auto flex max-w-md items-center gap-2 rounded-md border px-3 py-1.5 break-words'

/**
 * Results of saving. Both live regions stay mounted so that new text is announced. Portalled:
 * saving also works while a maximized panel hides the editor.
 */
export function SaveMessage({
  message,
  onDismiss,
}: {
  readonly message: Message | null
  readonly onDismiss: () => void
}) {
  return createPortal(
    <div className="z-toast pointer-events-none fixed inset-x-0 bottom-8 flex justify-center px-4">
      <div role="status">{message?.kind === 'status' && <p className={BOX}>{message.text}</p>}</div>
      <div role="alert">
        {message?.kind === 'error' && (
          <div className={BOX}>
            <p className="text-error min-w-0">{message.text}</p>
            <button
              type="button"
              aria-label={tr('Dismiss message')}
              title={tr('Dismiss')}
              onClick={onDismiss}
              className="text-fg-secondary hover:bg-hover hover:text-fg active:bg-pressed focus-visible:shadow-focus-inset flex size-[18px] shrink-0 items-center justify-center rounded-xs outline-none"
            >
              <X aria-hidden="true" className="size-icon-sm" />
            </button>
          </div>
        )}
      </div>
    </div>,
    document.body,
  )
}
