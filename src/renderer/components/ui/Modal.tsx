import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { cx } from './cx'

interface ModalProps {
  readonly label: string
  /** Escape and a click on the backdrop. */
  readonly onClose: () => void
  readonly className?: string
  readonly children: ReactNode
}

/**
 * A modal dialog. Unmounting closes it and returns the focus at once, so a caller that unmounts it
 * with `flushSync` can run a command where the focus was.
 */
export function Modal({ label, onClose, className, children }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null)

  useLayoutEffect(() => {
    const dialog = ref.current
    const previous = document.activeElement
    if (!dialog) return
    dialog.showModal()
    dialog.querySelector<HTMLElement>('[data-autofocus]')?.focus()
    return () => {
      dialog.close()
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus()
    }
  }, [])

  return createPortal(
    <dialog
      ref={ref}
      aria-label={label}
      onCancel={(event) => {
        event.preventDefault()
        // A dialog opened from another one closes alone.
        event.stopPropagation()
        onClose()
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
      onKeyDown={(event) => {
        // Keeps the shell's Escape shortcut from acting behind the dialog.
        if (event.key === 'Escape') event.stopPropagation()
      }}
      className={cx(
        'app-no-drag border-line-strong bg-popover text-fg shadow-popover backdrop:bg-overlay rounded-xl border p-0',
        className,
      )}
    >
      {children}
    </dialog>,
    document.body,
  )
}
