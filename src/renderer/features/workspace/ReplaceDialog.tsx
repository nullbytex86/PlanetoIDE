import { useId, useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { tr } from '../../i18n/tr'

const BUTTON = 'border-line h-control text-label rounded-sm border px-3 font-medium'

/** Asks before files are written. Cancel is focused and is what Escape does. */
export function ReplaceDialog({
  title,
  description,
  onCancel,
  onConfirm,
}: {
  readonly title: string
  readonly description: string
  readonly onCancel: () => void
  readonly onConfirm: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const titleId = useId()
  const textId = useId()

  // A layout effect: closing while still in the document returns focus to where it was.
  useLayoutEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    cancelRef.current?.focus()
    return () => dialog?.close()
  }, [])

  return createPortal(
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={textId}
      onCancel={(event) => {
        event.preventDefault()
        onCancel()
      }}
      onKeyDown={(event) => {
        // Keeps the shell's Escape shortcut from acting behind the dialog.
        if (event.key === 'Escape') event.stopPropagation()
      }}
      className="border-line-strong bg-popover text-fg shadow-popover backdrop:bg-overlay m-auto w-96 rounded-xl border p-4"
    >
      <h2 id={titleId} className="text-heading font-semibold break-words">
        {title}
      </h2>
      <p id={textId} className="text-body text-fg-secondary mt-2 break-words whitespace-pre-line">
        {description}
      </p>
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <button
          ref={cancelRef}
          type="button"
          onClick={onCancel}
          className={`${BUTTON} hover:bg-hover active:bg-pressed`}
        >
          {tr('Cancel')}
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className={`${BUTTON} text-error hover:bg-hover active:bg-pressed`}
        >
          {tr('Replace')}
        </button>
      </div>
    </dialog>,
    document.body,
  )
}
