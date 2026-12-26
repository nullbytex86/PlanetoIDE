import { Check, ChevronRight, Circle } from 'lucide-react'
import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { cx } from '../../components/ui/cx'
import type { MenuItem } from '../commands/menus'

export type InitialFocus = 'first' | 'last' | 'none'

interface MenuPopupProps {
  readonly label: string
  readonly items: readonly MenuItem[]
  readonly anchor: DOMRect
  readonly placement: 'below' | 'right'
  readonly initialFocus: InitialFocus
  /** Close this level: Escape, or ArrowLeft in a submenu. */
  readonly onClose: () => void
  /** Close every level. */
  readonly onDismiss: () => void
  readonly onRun: (item: MenuItem) => void
  /** Left and right arrows move along the menu bar. */
  readonly onStep?: (direction: -1 | 1) => void
}

const MARGIN = 6

const itemsOf = (menu: HTMLElement | null): HTMLElement[] => [
  ...(menu?.querySelectorAll<HTMLElement>('[data-menu-item]') ?? []),
]

function position(element: HTMLElement, anchor: DOMRect, placement: 'below' | 'right'): void {
  const { offsetWidth: width, offsetHeight: height } = element
  let left = anchor.left
  let top = anchor.bottom + 2
  if (placement === 'right') {
    left = anchor.right + 2
    if (left + width > window.innerWidth - MARGIN) left = anchor.left - width - 2
    top = anchor.top - 4
  }
  element.style.left = `${Math.max(MARGIN, Math.min(left, window.innerWidth - width - MARGIN))}px`
  element.style.top = `${Math.max(MARGIN, Math.min(top, window.innerHeight - height - MARGIN))}px`
}

export function MenuPopup(props: MenuPopupProps) {
  const { label, items, anchor, placement, initialFocus } = props
  const { onClose, onDismiss, onRun, onStep } = props
  const rootRef = useRef<HTMLDivElement>(null)
  const id = useId()
  const [submenu, setSubmenu] = useState<{
    readonly key: string
    readonly anchor: DOMRect
    readonly focus: InitialFocus
  } | null>(null)
  const [activeKey, setActiveKey] = useState<string | null>(null)

  useLayoutEffect(() => {
    if (rootRef.current) position(rootRef.current, anchor, placement)
  }, [anchor, placement])

  useLayoutEffect(() => {
    if (initialFocus === 'none') return
    const entries = itemsOf(rootRef.current)
    entries[initialFocus === 'first' ? 0 : entries.length - 1]?.focus()
  }, [initialFocus, label])

  const openSubmenu = (item: MenuItem, element: HTMLElement, focus: InitialFocus) => {
    if (!item.children || item.reason !== null) return
    setSubmenu({ key: item.key, anchor: element.getBoundingClientRect(), focus })
  }

  const closeSubmenu = () => {
    const parent = itemsOf(rootRef.current).find(
      (entry) => entry.dataset['menuKey'] === submenu?.key,
    )
    setSubmenu(null)
    parent?.focus()
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    // Portal events bubble to the parent menu, which must not handle them again.
    event.stopPropagation()
    const entries = itemsOf(rootRef.current)
    const index = entries.findIndex((entry) => entry === document.activeElement)
    const current = items[index]
    const moves: Record<string, number> = {
      ArrowDown: (index + 1) % entries.length,
      ArrowUp: (index <= 0 ? entries.length : index) - 1,
      Home: 0,
      End: entries.length - 1,
    }
    const move = moves[event.key]
    if (move !== undefined) {
      entries[move]?.focus()
    } else if (event.key === 'Escape') {
      onClose()
    } else if (event.key === 'Tab') {
      onDismiss()
    } else if (event.key === 'ArrowRight') {
      const element = entries[index]
      if (current?.children && element) openSubmenu(current, element, 'first')
      else onStep?.(1)
    } else if (event.key === 'ArrowLeft') {
      if (placement === 'right') onClose()
      else onStep?.(-1)
    } else if (event.key.length === 1 && event.key !== ' ' && !event.ctrlKey && !event.altKey) {
      const letter = event.key.toLowerCase()
      const order = entries.map((_, offset) => (index + 1 + offset) % entries.length)
      const match = order.find((at) => items[at]?.label.toLowerCase().startsWith(letter))
      if (match !== undefined) entries[match]?.focus()
    } else {
      // Enter and Space stay native: they click the button.
      return
    }
    event.preventDefault()
  }

  const activate = (item: MenuItem, element: HTMLElement) => {
    if (item.reason !== null) return
    if (item.children) openSubmenu(item, element, 'first')
    else onRun(item)
  }

  const open = items.find((item) => item.key === submenu?.key)
  const active = items.find((item) => item.key === activeKey)
  const checkable = items.some((item) => item.role !== 'menuitem')

  return createPortal(
    <>
      <div
        ref={rootRef}
        data-menu-layer
        onKeyDown={handleKeyDown}
        className="motion-pop app-no-drag z-popover border-line-strong bg-popover shadow-popover text-body text-fg fixed flex max-h-[calc(100vh-12px)] w-64 flex-col overflow-y-auto rounded-md border p-1"
      >
        <div role="menu" aria-label={label} className="flex flex-col">
          {items.map((item) => {
            const disabled = item.reason !== null
            const reasonId = `${id}-${item.key}`
            const Mark = item.role === 'menuitemradio' ? Circle : Check
            return (
              <div key={item.key} role="none" className="flex flex-col">
                {item.separated && <div role="separator" className="border-line my-1 border-t" />}
                <button
                  type="button"
                  role={item.role}
                  tabIndex={-1}
                  data-menu-item
                  data-menu-key={item.key}
                  aria-checked={item.role === 'menuitem' ? undefined : item.checked === true}
                  aria-disabled={disabled || undefined}
                  aria-describedby={disabled ? reasonId : undefined}
                  aria-haspopup={item.children ? 'menu' : undefined}
                  aria-expanded={item.children ? submenu?.key === item.key : undefined}
                  aria-keyshortcuts={
                    /^(?:Ctrl|⌘)/.test(item.detail ?? '') ? item.detail : undefined
                  }
                  onFocus={() => setActiveKey(item.key)}
                  onPointerEnter={(event) => {
                    event.currentTarget.focus()
                    if (item.children) openSubmenu(item, event.currentTarget, 'none')
                    else setSubmenu(null)
                  }}
                  onClick={(event) => activate(item, event.currentTarget)}
                  className={cx(
                    'h-row-compact focus:bg-hover focus-visible:shadow-focus-inset flex w-full shrink-0 items-center gap-2 rounded-sm px-2 text-left outline-none',
                    disabled ? 'text-fg-muted cursor-default!' : 'active:bg-pressed',
                  )}
                >
                  {checkable && (
                    <span aria-hidden="true" className="size-icon-sm flex shrink-0 items-center">
                      {item.checked === true && <Mark className="size-icon-sm" />}
                    </span>
                  )}
                  <span className="min-w-0 flex-1 truncate">{item.label}</span>
                  {item.detail !== undefined && (
                    <span className="text-label text-fg-secondary max-w-28 shrink-0 truncate">
                      {item.detail}
                    </span>
                  )}
                  {item.children && (
                    <ChevronRight aria-hidden="true" className="size-icon-sm shrink-0" />
                  )}
                </button>
                {disabled && (
                  <span id={reasonId} className="sr-only">
                    {item.reason}
                  </span>
                )}
              </div>
            )
          })}
        </div>
        {/* The same reason for the eyes; the line is reserved so that the menu does not jump. */}
        {items.some((item) => item.reason !== null) && (
          <p
            aria-hidden="true"
            className="border-line text-label text-fg-secondary mt-1 min-h-7 shrink-0 border-t px-2 pt-1.5"
          >
            {active?.reason}
          </p>
        )}
      </div>
      {submenu && open?.children && (
        <MenuPopup
          key={open.key}
          label={open.label}
          items={open.children}
          anchor={submenu.anchor}
          placement="right"
          initialFocus={submenu.focus}
          onClose={closeSubmenu}
          onDismiss={onDismiss}
          onRun={onRun}
          onStep={onStep}
        />
      )}
    </>,
    document.body,
  )
}
