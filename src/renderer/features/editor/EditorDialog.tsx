import { useId, useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { cx } from '../../components/ui/cx'
import { tr } from '../../i18n/tr'

export interface DialogAction {
  readonly label: string
  readonly onSelect: () => void
  readonly tone?: 'danger' | 'primary'
}

interface EditorDialogProps {
  readonly title: string
  readonly description: string
  /** The safe choice: first, focused, and what Escape does. */
  readonly onCancel: () => void
  readonly actions: readonly DialogAction[]
}

const BUTTON = 'border-line h-control text-label rounded-sm border px-3 font-medium'
const TONES = {
  danger: 'text-error hover:bg-hover active:bg-pressed',
  primary: 'bg-accent-purple text-on-accent',
}

/** Modal question. Portalled, because the editor region can be hidden by a maximized panel. */
export function EditorDialog({ title, description, onCancel, actions }: EditorDialogProps) {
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
      <p id={textId} className="text-body text-fg-secondary mt-2 break-words">
        {description}
      </p>
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <button
          ref={cancelRef}
          type="button"
          onClick={onCancel}
          className={cx(BUTTON, 'hover:bg-hover active:bg-pressed')}
        >
          {tr('Cancel')}
        </button>
        {actions.map((action) => (
          <button
            key={action.label}
            type="button"
            onClick={action.onSelect}
            className={cx(BUTTON, action.tone ? TONES[action.tone] : 'hover:bg-hover')}
          >
            {action.label}
          </button>
        ))}
      </div>
    </dialog>,
    document.body,
  )
}
