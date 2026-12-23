import { useEffect, useId, useRef, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { cx } from '../../components/ui/cx'

export type ContextMenuItem = {
  /** Needed when two items can have the same label. */
  readonly id?: string
  readonly label: string
  /** Secondary text, e.g. to tell equal names apart. */
  readonly detail?: string
} & (
  | { readonly onSelect: () => void }
  /** Shown, focusable and explained by `disabledReason` of the menu. */
  | { readonly onSelect?: undefined }
)

interface ContextMenuProps {
  readonly label: string
  readonly x: number
  readonly y: number
  readonly items: readonly ContextMenuItem[]
  /** Why the items without an action are disabled. */
  readonly disabledReason: string
  /** `restoreFocus` is false when the user moved elsewhere with the pointer. */
  readonly onClose: (restoreFocus: boolean) => void
}

const MARGIN = 6

export function ContextMenu(props: ContextMenuProps) {
  const { label, x, y, items, disabledReason, onClose } = props
  const rootRef = useRef<HTMLDivElement>(null)
  const reasonId = useId()

  useEffect(() => {
    const root = rootRef.current
    if (!root) return
    const { offsetWidth: width, offsetHeight: height } = root
    root.style.left = `${Math.max(MARGIN, Math.min(x, window.innerWidth - width - MARGIN))}px`
    root.style.top = `${Math.max(MARGIN, Math.min(y, window.innerHeight - height - MARGIN))}px`
    root.querySelector<HTMLElement>('[role="menuitem"]')?.focus()
  }, [x, y])

  useEffect(() => {
    const dismiss = () => onClose(false)
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && rootRef.current?.contains(event.target)) return
      onClose(false)
    }
    window.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('resize', dismiss)
    window.addEventListener('blur', dismiss)
    window.addEventListener('wheel', dismiss)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('resize', dismiss)
      window.removeEventListener('blur', dismiss)
      window.removeEventListener('wheel', dismiss)
    }
  }, [onClose])

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    // Portal events bubble to the React parent; the tree must not see them.
    event.stopPropagation()
    if (event.key === 'Escape' || event.key === 'Tab') {
      event.preventDefault()
      onClose(true)
      return
    }
    const entries = [...(rootRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])]
    const index = entries.findIndex((entry) => entry === document.activeElement)
    const targets: Record<string, number> = {
      ArrowDown: (index + 1) % entries.length,
      ArrowUp: (index - 1 + entries.length) % entries.length,
      Home: 0,
      End: entries.length - 1,
    }
    const next = entries[targets[event.key] ?? -1]
    if (!next) return
    event.preventDefault()
    next.focus()
  }

  return createPortal(
    <div
      ref={rootRef}
      onKeyDown={handleKeyDown}
      onContextMenu={(event) => {
        event.preventDefault()
        event.stopPropagation()
      }}
      className="motion-pop z-popover border-line-strong bg-popover shadow-popover text-body text-fg fixed w-56 rounded-md border p-1"
    >
      <div role="menu" aria-label={label}>
        {items.map((item) => {
          const disabled = item.onSelect === undefined
          return (
            <button
              key={item.id ?? item.label}
              type="button"
              role="menuitem"
              tabIndex={-1}
              aria-disabled={disabled || undefined}
              aria-describedby={disabled ? reasonId : undefined}
              onClick={() => {
                if (!item.onSelect) return
                onClose(true)
                item.onSelect()
              }}
              className={cx(
                'h-row-compact focus-visible:shadow-focus-inset flex w-full items-center rounded-sm px-2 text-left outline-none',
                disabled
                  ? 'text-fg-secondary opacity-disabled cursor-default!'
                  : 'hover:bg-hover focus:bg-hover active:bg-pressed',
              )}
            >
              <span className="min-w-0 flex-1 truncate">{item.label}</span>
              {item.detail !== undefined && (
                <span className="text-label text-fg-secondary ml-2 max-w-24 shrink-0 truncate">
                  {item.detail}
                </span>
              )}
            </button>
          )
        })}
      </div>
      {items.some((item) => !item.onSelect) && (
        <p id={reasonId} className="border-line text-label text-fg-secondary mt-1 border-t p-2">
          {disabledReason}
        </p>
      )}
    </div>,
    document.body,
  )
}
